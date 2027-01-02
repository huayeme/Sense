import type { Conversation, View, ViewState } from '../interface/index.ts';
import type { History, Notification, Summary } from './api.d.ts';
import { cache } from './cache.ts';
import { applyEvent, list, readReceipt } from './chat.ts';
import { eventFeed, progressBuffer } from './events.ts';
import { compactionHint, recordOutcome } from './state.ts';

export function followSessions(state: ViewState, view: View, refresh: (item: Conversation) => Promise<void>,
  scope: (item: Conversation) => (string | undefined)[], checkDrafts: (item: Conversation) => void, resumeHistory: () => void) {
  const { sessions } = state.workspace;
  const local = new Map<string, { item: Conversation; accept(id: string): void; finish(summary: Summary): void }>();
  const dirty = new WeakSet<Conversation>();
  let resetPending = false;
  let epoch = 0;
  let expected: History['live'];
  const buffer = progressBuffer(({ event }) => {
    const item = state.active;
    if (event.type === 'compaction') {
      if (item.compaction === event.active) return;
      item.compaction = event.active;
      syncSession(item);
      view.syncModel();
    } else {
      const turn = item.turns?.at(-1);
      if (!turn?.pending) return;
      const part = applyEvent(turn, event);
      if (part) view.updateAnswer(turn, part);
    }
  });

  // A failed stream isn't a visible interruption while short requests still keep
  // the selected task current. Allow a full fallback interval before notifying.
  let disconnected = false, notified = false;
  let grace: ReturnType<typeof setTimeout> | undefined;
  function syncReconnect(current = false) {
    const item = state.active;
    const waiting = disconnected && item.id && item.turns && !item.after && (!item.sending || item.accepted) &&
      (item.generation === 'running' || item.compaction);
    if (!waiting || current) {
      clearTimeout(grace);
      grace = undefined;
      if (notified) view.showLiveReconnect(false);
      notified = false;
    }
    if (waiting && !grace && !notified) {
      grace = setTimeout(() => {
        grace = undefined;
        notified = true;
        view.showLiveReconnect(true);
      }, 15000);
    }
  }

  function syncSession(item: Conversation) {
    syncReconnect();
    view.syncSession(item);
  }

  function update(item: Conversation, finished = false) {
    // Don't let every missing delta defeat history backoff. A final result
    // deserves an immediate catch-up, even if the prior snapshot failed.
    if (item.poll && !finished) return;
    cache.invalidate(...scope(item));
    if (item !== state.active || item.after) return;
    if (item.loading || item.paging) dirty.add(item);
    else { dirty.delete(item); void refresh(item); }
  }

  function change(summary: Summary, seq?: number) {
    const { id, title, status, key, compact } = summary;
    const own = local.get(key);
    own?.accept(id);
    let item = own?.item ?? sessions.find(row => row.id === id || (!row.id && row.savedDrafts?.some(d => d.receipt?.key === key)));
    if (!item) {
      item = { mode: 'chat', id, title, time: new Date(summary.updatedAt).toLocaleDateString() };
      sessions.unshift(item);
    }
    if (!item.id) return checkDrafts(item);
    if (own && status !== 'running') {
      own.finish(summary);
      return;
    }
    if (item.sending && !own) return;
    const previous = item.generation;
    const running = status === 'running';
    const wasCompacting = !!item.compaction;
    item.compaction = !!compact && running;
    const skipped = status === 'failed' && compactionHint(summary.code);
    item.generation = skipped ? 'done' : status === 'failed' ? 'error' : status;
    if (!skipped) recordOutcome(item, state.active, status);
    const phaseChanged = wasCompacting !== item.compaction;
    if (previous !== item.generation || !running) {
      syncSession(item);
      if (item === state.active) view.renderAppFrame(true);
    } else if (phaseChanged) {
      syncSession(item);
      if (item === state.active) view.syncModel();
      // A phase change within a running turn does not invalidate its progress buffer.
      if (seq === undefined) return;
    }
    if (!running) checkDrafts(item);
    if (seq !== undefined && buffer.matches(key, seq)) return;
    if (item === state.active) {
      expected = seq !== undefined && !compact ? { key, seq } : undefined;
      if (expected && item.loading) return;
      buffer.reset();
    }
    update(item, !running);
  }

  // Only needed after a server restart or more changes than the replay window.
  async function reconcile() {
    const version = ++epoch;
    cache.invalidate('chats');
    const rows = (await list()).chats;
    if (version !== epoch) return;
    resetPending = false;
    for (const row of rows) {
      const existing = sessions.find(item => item.id === row.id);
      if (!existing) sessions.push({ ...row, mode: 'chat', generation: row.busy ? 'running' : 'done' });
      else if (!existing.sending) {
        cache.invalidate(...scope(existing));
        if (!row.busy && existing.generation === 'running') {
          existing.generation = 'done';
          existing.compaction = false;
        }
      }
    }
    syncReconnect();
    view.renderSessions();
    if (state.active.id) update(state.active);
  }

  function receive(event: Notification) {
    const item = state.active;
    if (event.type === 'progress') {
      if (!item.after && !buffer.push(event, !!item.loading || !!item.paging)) update(item);
      return;
    }
    if (event.type === 'change') {
      if (resetPending) { epoch++; feed.retry(); }
      return change(event.summary);
    }
    if (event.reset) resetPending = true;
    if (resetPending) void reconcile().catch(feed.retry);
    // A cursor may have expired while this tab was asleep. An absent task
    // isn't proof of success or failure: ask for its original receipt.
    for (const [key, pending] of local) {
      if (!pending.item.accepted || event.active.some(row => row.key === key) || event.changes.some(row => row.key === key)) continue;
      void readReceipt(key).then(result => {
        if (local.get(key) !== pending || result.status === 'running') return;
        const unknown = result.status === 'unknown';
        pending.finish({ key, id: pending.item.id!, updatedAt: Date.now(),
          status: unknown ? 'failed' : result.status, code: unknown ? 'DISCONNECTED' : undefined });
      }).catch(feed.retry);
    }
    const latest = new Map<string, Summary>();
    for (const row of [...event.changes, ...event.active]) {
      if (local.has(row.key) && row.status !== 'running') {
        latest.delete(row.id);
        change(row);
      } else latest.set(row.id, row);
    }
    for (const row of latest.values()) change(row, row.id === item.id && row.status === 'running' ? event.seq : undefined);
    // A summary alone doesn't recover missed text. The selected sequence must
    // match, or a fresh history snapshot must fill the gap first.
    const active = event.active.find(row => row.id === item.id);
    if (active && ((active.compact && event.seq === 0) || buffer.matches(active.key, event.seq))) syncReconnect(true);
  }

  const feed = eventFeed(receive, offline => {
    if (disconnected === offline) return;
    disconnected = offline;
    syncReconnect();
    if (!offline) resumeHistory();
  });
  return {
    get enabled() { return feed.enabled; },
    syncSession,
    watch(initial?: string) {
      syncReconnect(true);
      expected = undefined;
      buffer.reset();
      feed.watch(state.active.id, initial);
    },
    resume: feed.resume,
    track(key: string, item: Conversation, accept: (id: string) => void) {
      const { promise, resolve } = Promise.withResolvers<Summary>();
      local.set(key, { item, accept, finish: resolve });
      return promise;
    },
    forget(key: string) { local.delete(key); },
    completed(item: Conversation) {
      if (item === state.active) { expected = undefined; buffer.reset(); }
      update(item, true);
    },
    loaded(item: Conversation, page?: History) {
      if (item !== state.active || !feed.enabled) return;
      const again = dirty.delete(item);
      const missed = expected && page && (!page.live || expected.key !== page.live.key || expected.seq > page.live.seq);
      expected = undefined;
      if (item.poll) { buffer.reset(); return; }
      if (again || missed || !buffer.snapshot(page)) update(item);
      else if (page) syncReconnect(true);
    },
  };
}
