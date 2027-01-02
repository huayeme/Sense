import type { Preferences, PromptScope, Conversation, Direction, Turn, DraftFile, ForkAction } from '../interface/index.ts';
import type { End, History } from './api.d.ts';
import { mount, titles } from '../interface/index.ts';
import { cache } from './cache.ts';
import { logoutSite, nextReadDelay, sessionExpiresAt, requestJson, request, requestId, RequestRejected } from './session.ts';
import { compactionHint, createState, conversationActions, recordOutcome } from './state.ts';
import { modelActions } from './models.ts';
import * as chats from './chat.ts';
import { followSessions } from './live.ts';

export async function startApp(preferences: Preferences, ready: () => void) {
  const state = createState(preferences);
  // Only an unsent composer owns this slot. Sending transfers ownership to the
  // session list before any upload, independently of the server-assigned id.
  let blank: Conversation | undefined = state.active;
  const sessions = state.workspace.sessions;
  const models = modelActions(state.catalog, () => { void view.reloadModels(); });
  // Each advanced patch returns the complete snapshot. Apply responses in edit order.
  let advancedWrite = Promise.resolve();
  const view = await mount(state, {
    ...conversationActions(), ...models,
    resolveThinking: item => thinkingFor(item).effective,
    async searchMessages(query, signal) {
      let partial = false;
      const hits = await requestJson('search', { query }, AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        (_, headers) => { partial = headers.has('X-Search-Partial'); });
      return { hits, partial };
    },
    async locate(item, turn, signal) {
      if (item.turns?.some(t => t.id === turn)) return () => selectSession(item);
      const params = new URLSearchParams({ id: item.id!, around: turn });
      const page = await requestJson(`chat?${params}`, undefined, AbortSignal.any([signal, AbortSignal.timeout(15000)]));
      if (!page.paging.ids.includes(turn) || item.sending || item.paging) throw new Error('NOT_FOUND');
      return () => {
        if (signal.aborted) return;
        cache.invalidate(...scope(item));
        mergeHistory(item, page);
        item.model = page.model;
        item.thinking ??= page.thinking;
        item.compaction = page.compaction;
        item.generation = page.busy ? 'running' : 'done';
        if (!page.paging.after) cache.put(scope(item), page);
        selectSession(item);
      };
    },
    retryWorkspace() {
      if (state.workspace.status !== 'error') return;
      state.workspace.status = 'loading';
      view.syncWorkspace();
      void loadWorkspace();
    },
    selectSession, loadHistory, loadPage, warmRecent, scope, compact, stopReply, sendMessage, forkTurn, logoutSite, sessionExpiresAt,
    login: chats.login, answer: chats.answer,
    readAdvanced: signal => requestJson('advanced', undefined, AbortSignal.any([signal, AbortSignal.timeout(15000)])),
    changeAdvanced(change) {
      const task = advancedWrite.then(() => requestJson('advanced', change, AbortSignal.timeout(15000)));
      advancedWrite = task.then(() => {}, () => {});
      return task;
    },
    commandMcp: chats.commandMcp,
    changeMcp: change => requestJson('mcp', change, AbortSignal.timeout(30000)),
    mcp(id, reload) {
      const params = new URLSearchParams(id ? { id } : {});
      const signal = AbortSignal.timeout(30000);
      return reload && id ? requestJson(`mcp/reload?${params}`, {}, signal) : requestJson(`mcp?${params}`, undefined, signal);
    },
    extensions(id, reload) {
      const params = new URLSearchParams(id ? { id } : {});
      if (reload && id) return requestJson(`extensions/reload?${params}`, {});
      return requestJson(`extensions?${params}`, undefined, AbortSignal.timeout(15000));
    },
    async skills(id, reload) {
      const params = new URLSearchParams(id ? { id } : {});
      if (reload && id) return requestJson(`skills/reload?${params}`, {});
      return requestJson(`skills?${params}`, undefined, AbortSignal.timeout(15000));
    },
    previewSkills(apply) {
      const controller = new AbortController();
      const { signal } = controller;
      let timer: ReturnType<typeof setTimeout> | undefined, delay: number | undefined;
      async function read() {
        const page = await requestJson('skills?', undefined, AbortSignal.any([signal, AbortSignal.timeout(15000)])).catch(() => null);
        if (signal.aborted) return;
        if (page) return apply(page);
        delay = nextReadDelay(delay);
        timer = setTimeout(read, delay);
      }
      void read();
      return () => { controller.abort(); clearTimeout(timer); };
    },
    skill(path, id) {
      const params = new URLSearchParams({ path });
      if (id) params.set('id', id);
      return requestJson(`skill?${params}`, undefined, AbortSignal.timeout(15000));
    },
    setResource(kind, path, enabled) { return requestJson(kind, { path, enabled }, AbortSignal.timeout(30000)); },
    templates(id, reload) {
      const params = new URLSearchParams(id ? { id } : {});
      return reload && id ? requestJson(`templates/reload?${params}`, {}, AbortSignal.timeout(30000))
        : requestJson(`templates?${params}`, undefined, AbortSignal.timeout(15000));
    },
    async createTemplate(name, markdown) {
      await request('templates', { name, markdown }, AbortSignal.timeout(15000));
    },
    readPrompt: (scope, id, signal) => {
      const timeout = AbortSignal.timeout(15000);
      return requestJson(`prompt?${promptParams(scope, id)}`, undefined, signal ? AbortSignal.any([signal, timeout]) : timeout);
    },
    async savePrompt(scope, id, draft) {
      await request(`prompt?${promptParams(scope, id)}`, draft, AbortSignal.timeout(15000));
    },
  }, ready);

  const reads = new WeakMap<Conversation, AbortController>();
  const retryDelay = new WeakMap<Conversation, number>();
  const live = followSessions(state, view, refresh, scope, checkDrafts, resumeHistory);

  function thinkingFor(item: Conversation) {
    const level = item.thinking ?? (item.id ? 'auto' : preferences.defaultThinking);
    const ref = models.resolveModel(item.selection ?? item.model);
    const model = state.catalog.providers.find(p => p.id === ref?.provider)?.models.find(m => m.id === ref?.id);
    const requested = level !== 'auto' && model?.thinking && model.levels.includes(level) ? level : 'auto';
    return { requested, effective: requested === 'auto' ? model?.defaultThinking : requested } as const;
  }

  function showError(error: unknown, item?: Conversation) {
    view.showError(error instanceof Error ? error : new Error(String(error)), item);
  }

  function promptParams(scope: PromptScope, id?: string) {
    const params = new URLSearchParams({ scope });
    if (id) params.set('id', id);
    return params;
  }

  let selectionKey: string;
  function remember() {
    if (!selectionKey) return;
    if (state.active.id) sessionStorage.setItem(selectionKey, state.active.id);
    else sessionStorage.removeItem(selectionKey);
  }

  async function loadWorkspace() {
    try {
      const { workspace, name, projectTrusted, cursor, chats: rows } = await chats.list();
      Object.assign(state.workspace, { dir: workspace, name, projectTrusted, status: 'ready' });
      selectionKey = 'sense:chat:' + workspace;
      const known = new Set(sessions.map(item => item.id));
      for (const row of rows) if (!known.has(row.id)) sessions.push({
        ...row, mode: 'chat', title: row.title || titles.newTitle,
        time: new Date(row.updatedAt).toLocaleDateString(), generation: row.busy ? 'running' : null,
      });
      view.syncWorkspace();
      const saved = sessions.find(item => item.id === sessionStorage.getItem(selectionKey));
      const canResume = state.active.mode === 'empty' && !state.active.messageDraft &&
        !state.active.initialPrompt && view.canRestore();
      if (saved && canResume) selectSession(saved);
      else if (state.active.id) remember();
      live.watch(cursor);
      if (view.sidebarOpen()) warmRecent();
    } catch (error) {
      if (state.workspace.status === 'ready') return showError(error);
      state.workspace.status = 'error';
      view.syncWorkspace();
    }
  }

  function scope(item: Conversation) {
    return ['history', state.workspace.dir, item.id];
  }

  // A history entry with the same text is not proof that this particular send arrived.
  // Only reconcile saved drafts; never touch a draft the user has already taken back.
  const checking = new Set<string>();
  function checkDrafts(item: Conversation) {
    for (const draft of item.savedDrafts ?? []) {
      const { receipt } = draft;
      if (!receipt || checking.has(receipt.key)) continue;
      const { key } = receipt;
      checking.add(key);
      void chats.readReceipt(key).catch(() => ({ status: 'unknown' as const })).then(result => {
        const drafts = item.savedDrafts;
        const index = drafts?.indexOf(draft) ?? -1;
        if (!drafts || index < 0) return;
        if (result.status === 'unknown' || !result.id || (item.id ? item.id !== result.id : item.sending)) {
          if (receipt.status === 'running' && item.generation !== 'running') {
            receipt.status = 'unknown';
            if (state.active === item) view.syncSavedDraft(item);
          }
          return;
        }
        // The server registers a running receipt before model validation. Keep a fallback
        // until history stops being busy and the final receipt confirms success.
        if (result.status === 'running') receipt.status = 'running';
        else if (result.status === 'failed') {
          delete draft.receipt;
          draft.error = new Error('SEND_FAILED');
        } else if (['done', 'stopped', 'truncated'].includes(result.status)) drafts.splice(index, 1);
        else return;
        if (!item.sending) recordOutcome(item, state.active, result.status);
        const recoveredId = !item.id;
        if (recoveredId) {
          item.id = result.id;
          delete item.initialPrompt;
          if (state.active === item) { remember(); live.watch(); }
        }
        if (state.active === item) view.syncSavedDraft(item);
        live.syncSession(item);
        if (recoveredId) void refresh(item);
        else if (result.status === 'running' && item.generation !== 'running' && !item.poll) {
          schedulePoll(item);
        }
      }).finally(() => checking.delete(key));
    }
  }
  addEventListener('online', () => { sessions.forEach(checkDrafts); resumeHistory(); });

  function schedulePoll(item: Conversation) {
    clearTimeout(item.poll ?? undefined);
    item.poll = setTimeout(() => { item.poll = null; void refresh(item); }, 1500);
  }

  // An unavailable snapshot says nothing about the outcome of a send or compaction.
  // Only retry an already displayed conversation; an empty view owns its explicit retry.
  function resumeHistory() {
    const item = state.active;
    if (retryDelay.has(item) && !item.loading && !item.paging) void refresh(item);
  }
  function retryHistory(item: Conversation) {
    const delay = nextReadDelay(retryDelay.get(item));
    retryDelay.set(item, delay);
    clearTimeout(item.poll ?? undefined);
    item.poll = null;
    if (item !== state.active) return;
    item.poll = setTimeout(() => {
      item.poll = null;
      if (item === state.active) resumeHistory();
    }, delay);
  }

  function loadHistory(item: Conversation) {
    checkDrafts(item);
    if (!item.id || item.loading || item.paging) return;
    if (retryDelay.has(item)) {
      if (item === state.active) resumeHistory();
      return;
    }
    if (item.sending || (item.after && (live.enabled || item.generation !== 'running'))) return;
    if (item.turns && item.generation !== 'running' && item.generation !== 'error' && cache.fresh(scope(item))) return;
    refresh(item);
  }

  function warmRecent() {
    if (navigator.connection?.saveData) return;
    for (const item of sessions.filter(item => !item.archived && item !== state.active).slice(0, 2)) {
      if (!item.turns && !item.unread && item.generation !== 'running' && item.generation !== 'error') loadHistory(item);
    }
  }

  function mergeHistory(item: Conversation, page: History, direction?: Direction) {
    if (!direction) item.usage = page.usage;
    const incoming = chats.toTurns(page);
    const last = incoming.at(-1);
    if (page.live && last) last.pending = true;
    if ((!direction || (direction === 'after' && !page.paging.after)) && retryDelay.delete(item)) {
      clearTimeout(item.poll ?? undefined);
      item.poll = null;
    }
    return chats.mergeTurns(item, incoming, page.paging, direction);
  }

  async function loadPage(direction: Direction, automatic = false) {
    const item = state.active;
    const cursor = item[direction];
    if (!cursor || item.loading || item.sending || view.editing()) return;
    if (automatic && item.failedPages?.[direction]?.cursor === cursor) return;
    if (item.paging) {
      // A click can take over an in-flight prefetch without starting another request.
      if (!automatic && item.paging.direction === direction && item.paging.automatic) {
        item.paging.automatic = false;
        view.pageLoading(item);
      }
      return;
    }
    const request = item.paging = { direction, automatic };
    if (item.failedPages) delete item.failedPages[direction];
    if (!automatic) view.pageLoading(item);
    let tail: History | undefined;
    try {
      const page = await chats.historyOf(scope(item), direction, cursor);
      if (item[direction] !== cursor || item.sending || (item === state.active && view.editing())) return;
      mergeHistory(item, page, direction);
      if (direction === 'after' && !item.after) {
        tail = page;
        item.model = page.model;
        item.compaction = page.compaction;
        item.generation = page.busy ? 'running' : 'done';
        live.syncSession(item);
      }
      if (item === state.active) view.renderAppFrame(true);
    } catch (error) {
      if (item[direction] === cursor && !(error instanceof Error && error.name === 'AbortError')) {
        (item.failedPages ??= {})[direction] = { cursor, automatic: request.automatic };
      }
    } finally {
      item.paging = null;
      if (!request.automatic) view.pageLoading(item);
      live.loaded(item, tail);
      if (item === state.active && retryDelay.has(item) && !item.poll) resumeHistory();
      if (!live.enabled && !item.sending && item.generation === 'running' && !item.poll && !item.loading) schedulePoll(item);
    }
  }

  async function refresh(item: Conversation, completed?: End['status']) {
    if (item.loading || (item.sending && (!live.enabled || !item.accepted)) || item.paging) return;
    clearTimeout(item.poll ?? undefined);
    item.poll = null;
    const previous = item.generation;
    const retrying = retryDelay.has(item);
    const anchor = !item.turns || (retrying && item.after) ? view.savedAnchor(item) ?? item.turns?.[0]?.id : undefined;
    let changed = false;
    let snapshot: History | undefined;
    const last = item.turns?.at(-1);
    const tail = last?.pending && (!last.id || last.id.startsWith('pending-')) ? item.turns?.at(-2) : last;
    const since = live.enabled && !item.after ? tail?.id : undefined;
    const controller = new AbortController();
    reads.set(item, controller);
    item.loading = true;
    try {
      const page = await chats.historyOf(scope(item), anchor ? 'around' : since ? 'since' : null, anchor ?? since, true, controller.signal);
      if (controller.signal.aborted) return;
      snapshot = page;
      if ((anchor || since) && !page.paging.after) cache.put(scope(item), page);
      item.model = page.model;
      if (item.thinking === undefined || page.live || item.turns?.at(-1)?.pending) item.thinking = page.thinking;
      if (completed || !item.after || previous === 'error' || retrying) changed = mergeHistory(item, page);
      else item.usage = page.usage;
      item.compaction = page.compaction;
      item.generation = page.busy ? 'running' : completed ?? (previous === 'stopped' || previous === 'truncated' ? previous : 'done');
      const finishing = !page.busy && (previous === 'running' || item.savedDrafts?.some(d => d.receipt?.status === 'running'));
      if (previous === 'error' || finishing) checkDrafts(item);
      if (!live.enabled && page.busy && (state.active === item || previous === 'running')) schedulePoll(item);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      if (item.turns) retryHistory(item);
    } finally {
      reads.delete(item);
      item.loading = false;
      if (snapshot) live.syncSession(item);
      if (state.active === item) {
        if (!item.turns || (snapshot && (changed || previous !== item.generation))) view.renderAppFrame(true);
        else if (snapshot) view.syncModel();
      }
      live.loaded(item, snapshot);
    }
  }

  function setCompaction(item: Conversation, active: boolean) {
    item.compaction = active;
    live.syncSession(item);
    if (state.active === item) view.syncModel();
  }

  async function compact(item: Conversation, focus?: string) {
    if (!item.id || item.sending || item.compaction || item.generation === 'running') return showError(new Error('BUSY'), item);
    setCompaction(item, true);
    try {
      const result = await requestJson('compact', { id: item.id, focus });
      if (!live.enabled) recordOutcome(item, state.active, result.status);
      cache.invalidate(...scope(item));
      item.usage = result.usage;
      if (item === state.active) view.showCompaction(item, result.status);
    } catch (error) {
      if (error instanceof RequestRejected) {
        const hint = compactionHint(error.message);
        if (hint) return view.showCompaction(item, hint);
        if (error.message === 'COMPACT_FAILED') {
          if (!live.enabled) recordOutcome(item, state.active, 'failed');
          if (item !== state.active) return;
        }
      }
      showError(error, item);
    } finally {
      setCompaction(item, false);
      // Opening a background chat during compaction can start history polling.
      if (item.poll) void refresh(item);
    }
  }

  async function stopReply(item: Conversation) {
    if (item.upload) return item.upload.abort();
    if (!item.id || (!item.accepted && item.sending)) {
      item.stopRequested = true;
      return;
    }
    try { await chats.stop(item.id); }
    catch (error) { showError(error, item); }
  }

  const forks = new WeakMap<Turn, { kind: string; key: string }>();
  async function forkTurn(source: Conversation, turn: Turn, action: ForkAction, active: () => boolean) {
    if (!source.id || !turn.id || source.sending || !source.turns?.includes(turn)) throw new Error('BUSY');
    const send = action === 'regenerate' || typeof action === 'object';
    const model = models.resolveModel(source.selection ?? source.model);
    if (send && !model) throw new Error('MODEL_UNAVAILABLE');
    const thinking = thinkingFor(source).requested;
    const text = typeof action === 'object' ? action.edit : turn.question ?? '';
    const files = turn.attachments ?? [];
    const title = Array.from((text.trim() || files[0]?.name || source.title || titles.newTitle).replace(/\s+/g, ' ')).slice(0, 64).join('');
    const previous = forks.get(turn);
    const kind = typeof action === 'object' ? 'edit' : action;
    const key = previous?.kind === kind ? previous.key : requestId();
    forks.set(turn, { kind, key });
    const position = action === 'reply' ? 'at' : 'before';
    const page = await requestJson('branch', { id: source.id, turn: turn.id, position, title, key }, AbortSignal.timeout(30000));
    forks.delete(turn);
    cache.invalidate('chats');
    const item: Conversation = { id: page.id, usage: page.usage, title, mode: 'chat', model, thinking,
      turns: chats.toTurns(page), before: page.paging.before };
    if (action === 'question') view.recoverDraft(item, { text, files });
    if (active() && state.active === source) {
      view.beforeSelection();
      state.active = item;
      remember();
      view.afterSelection(source);
      live.watch();
    }
    if (send) return sendMessage(item, text, files);
    sessions.unshift(item);
    view.renderSessions();
    if (item === state.active) view.focusComposer();
  }

  async function sendMessage(item: Conversation, text: string, files: DraftFile[]) {
    if (item.compaction || item.sending || item.generation === 'running' || (item.loading && !item.turns) || (!text && !files.length)) return;
    const model = models.resolveModel(item.selection ?? item.model);
    if (state.active === item) view.prepareSend(item, model);
    if (!model) return;
    clearTimeout(item.poll ?? undefined);
    item.poll = null;
    retryDelay.delete(item);
    // Supersede any background read before appending the optimistic turn.
    reads.get(item)?.abort();
    if (item.id) cache.invalidate(...scope(item));
    const thinking = thinkingFor(item).requested;
    if (item === blank) blank = undefined;
    const quote = item.quoteDraft;
    const question = quote ? `> ${quote}\n\n${text}` : text;
    const turn: Turn = { question, attachments: files, answer: '', parts: [], pending: true };
    item.turns ??= [];
    item.turns.push(turn);
    item.after = null;
    if (!item.id) item.title = (text.trim() || files[0].name).slice(0, 64);
    Object.assign(item, { mode: 'chat', generation: 'running', time: titles.justNow, sending: true,
      accepted: false, stopRequested: false, messageDraft: '', quoteDraft: '', draftError: undefined });
    const index = sessions.indexOf(item);
    if (index >= 0) sessions.splice(index, 1);
    sessions.unshift(item);
    live.syncSession(item);
    if (item === state.active) {
      view.renderAppFrame(false, true);
      view.focusComposer();
    }
    const key = requestId();
    function accept(id: string) {
      if (item.accepted) return;
      delete item.initialPrompt;
      item.id = id;
      item.accepted = true;
      if (item === state.active) { remember(); live.watch(); }
      if (item.stopRequested) stopReply(item);
    }
    let completed: End['status'] | undefined;
    let refreshHistory = false;
    const finished = live.track(key, item, accept);
    try {
      item.upload = new AbortController();
      const tokens = await chats.upload(files, item.id, item.upload.signal);
      item.upload.signal.throwIfAborted();
      delete item.upload;
      const result = await chats.send(key, item.id ?? null, question, model, item.initialPrompt, tokens, thinking, accept, event => {
        if (event.type === 'compaction') return setCompaction(item, event.active);
        const part = chats.applyEvent(turn, event);
        if (item !== state.active || !part) return;
        view.updateAnswer(turn, part);
      }, live.enabled ? AbortSignal.timeout(30000) : undefined);
      if (result.type === 'accepted') {
        // The first send can beat the initial workspace list.
        if (!live.enabled) live.watch(result.cursor);
        const outcome = await finished;
        if (outcome.code === 'DISCONNECTED') throw new Error(outcome.code);
        if (outcome.status === 'failed' || outcome.status === 'running') throw new RequestRejected(outcome.code ?? 'SEND_FAILED');
        completed = outcome.status;
        refreshHistory = true;
      } else if (result.type === 'end') {
        completed = result.status;
        item.model = result.model;
        item.thinking = result.thinking;
        mergeHistory(item, result);
        cache.put(scope(item), result);
      }
    } catch (error) {
      refreshHistory = true;
      const recover = async () => {
        if (!live.enabled) return chats.receipt(key, accept);
        const receipt = await chats.readReceipt(key);
        if (receipt.status === 'unknown') return receipt.status;
        accept(receipt.id);
        if (receipt.status !== 'running') return receipt.status;
        const final = await finished;
        return final.status === 'running' || final.code === 'DISCONNECTED' ? 'unknown' : final.status;
      };
      const outcome = !item.upload && !completed && !(error instanceof RequestRejected)
        ? await recover().catch(() => 'unknown' as const) : 'failed';
      if (outcome !== 'failed' && outcome !== 'unknown') completed = outcome;
      if (completed) {
        // Preserve streamed content even if the subsequent history read fails.
        if (item.turns.at(-1) === turn) item.turns.splice(-1, 1, { ...turn, pending: false, truncated: completed === 'truncated' });
      } else {
        item.generation = 'error';
        const failed = outcome === 'failed' && !item.upload?.signal.aborted;
        if (failed) recordOutcome(item, state.active, 'failed');
        if (item.turns.at(-1)?.pending) item.turns.pop();
        view.recoverDraft(item, { text, quote, files,
          error: failed ? (error instanceof Error ? error : new Error('SEND_FAILED')) : undefined,
          receipt: outcome === 'unknown' ? { key, status: outcome } : undefined });
        if (outcome === 'unknown' && !item.id) setTimeout(() => checkDrafts(item), 1500);
        if (error instanceof Error && (error.message === 'NO_MODEL' || error.message === 'MODEL_UNAVAILABLE')) view.reloadModels();
        // Return to the welcome composer only when it can hold all the work.
        if (!item.id && !blank && !item.savedDrafts?.length && item === state.active) {
          blank = item;
          sessions.splice(sessions.indexOf(item), 1);
          item.mode = 'empty';
          item.title = '';
          view.renderSessions();
        }
      }
    } finally {
      live.forget(key);
      delete item.upload;
      item.compaction = false;
      item.sending = false;
      if (completed) {
        item.selection = null;
        cache.invalidate('chats');
        item.generation = completed;
        recordOutcome(item, state.active, completed);
        const last = item.turns.at(-1);
        if (completed === 'truncated' && last?.pending) last.truncated = true;
      }
      live.syncSession(item);
      if (item === state.active) view.renderAppFrame(true);
    }
    if (refreshHistory && item.id) {
      if (live.enabled) live.completed(item);
      else await refresh(item, completed);
    }
  }

  function selectSession(item: Conversation | null) {
    const previous = state.active;
    view.beforeSelection();
    state.active = item ?? (blank ??= { mode: 'empty' });
    if (item && !sessions.includes(item)) {
      sessions.push(item);
      view.renderSessions();
    }
    state.active.unread = undefined;
    remember();
    live.watch();
    if (item) loadHistory(item);
    view.afterSelection(previous);
  }

  view.reloadModels(false);
  loadWorkspace();
  return () => { live.resume(); view.resume(); };
}
