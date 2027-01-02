import type { ServerResponse } from 'node:http';
import type { Activity, Attachment, Chat, ChatMessage, HistoryPage } from '../adapter/index.ts';
import { randomUUID } from 'node:crypto';

export type Progress = Activity | { type: 'delta'; text: string };
type Status = 'running' | 'failed' | Awaited<ReturnType<Chat['send']>>;
export type Summary = {
  id: string; key: string; status: Status; updatedAt: number; title?: string; code?: string; compact?: boolean;
};
type Run = { summary: Summary; previous?: string; messages: ChatMessage[]; seq: number };
export type Notification =
  | { type: 'sync'; cursor: string; changes: Summary[]; active: Summary[]; seq: number; reset: boolean }
  | { type: 'change'; cursor: string; summary: Summary }
  | { type: 'progress'; key: string; seq: number; event: Progress };

// One feed per view. Only lifecycle changes are replayed; a missed delta is
// recovered from the current turn, never from an unbounded log of token chunks.
export function createEvents() {
  const clients = new Map<ServerResponse, string | null>();
  const active = new Map<string, Run>();
  const epoch = randomUUID();
  let revision = 0;
  const cursor = () => `${epoch}:${revision}`;
  const changes: Summary[] = [];
  function write(res: ServerResponse, frame: string) {
    if (res.destroyed || res.writableEnded) return;
    // A stalled reader must not retain the output of a long-running task.
    if (res.writableLength > 2 * 1024 * 1024) return res.destroy();
    try { res.write(frame); } catch { res.destroy(); }
  }
  const encode = (event: Notification) => `data: ${JSON.stringify(event)}\n\n`;
  function publish(summary: Summary) {
    revision++;
    changes.push(summary);
    if (changes.length > 256) changes.shift();
    const frame = encode({ type: 'change', cursor: cursor(), summary });
    for (const res of clients.keys()) write(res, frame);
  }
  function sync(params: URLSearchParams): Notification {
    const id = params.get('id');
    const [origin, position] = (params.get('cursor') ?? '').split(':');
    const missed = revision - Number(position);
    const reset = origin !== epoch || !Number.isInteger(missed) || missed < 0 || missed > changes.length;
    return { type: 'sync', cursor: cursor(), reset, changes: reset ? [] : changes.slice(changes.length - missed),
      active: Array.from(active.values(), run => run.summary), seq: active.get(id ?? '')?.seq ?? 0 };
  }
  function subscribe(res: ServerResponse, params: URLSearchParams) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    clients.set(res, params.get('id'));
    write(res, encode(sync(params)));
    const timer = setInterval(() => write(res, ':heartbeat\n\n'), 15000).unref();
    res.once('close', () => { clearInterval(timer); clients.delete(res); });
  }

  function begin(chat: Chat, key: string, input?: { text: string; files: Attachment[] }) {
    const { id } = chat;
    const updatedAt = Date.now();
    const previous = input ? chat.history({ limit: 1 })?.paging.ids.at(-1) : undefined;
    const summary: Summary = { id, key, updatedAt, status: 'running', compact: !input };
    const messages: ChatMessage[] = [];
    if (input) {
      if (!previous) summary.title = (input.text.trim() || input.files[0].name).slice(0, 64);
      const attachments = input.files.map(({ token, type, name, size }) => ({ token, type, name, size }));
      messages.push({ role: 'user', timestamp: updatedAt, text: input.text, attachments: attachments.length ? attachments : undefined });
    }
    const run: Run = { summary, previous, messages, seq: 0 };
    active.set(id, run);
    publish(summary);
    return {
      progress(event: Progress) {
        if (active.get(id) !== run) return;
        const timestamp = Date.now();
        // Background views receive summaries, not the selected turn's progress stream.
        if (event.type === 'compaction') {
          run.summary = { ...summary, compact: event.active };
          publish(run.summary);
        } else if (event.type === 'result') {
          const tool = messages.findLast(m => m.role === 'tool' && m.id === event.id);
          if (tool) Object.assign(tool, { text: event.text, status: event.status });
        } else if (event.type === 'tool') {
          const { type, ...tool } = event;
          messages.push({ ...tool, role: 'tool', timestamp });
        } else {
          const role = event.type === 'delta' ? 'assistant' : 'thinking';
          const last = messages.at(-1);
          if (last?.role === role) last.text += event.text;
          else messages.push({ role, timestamp, text: event.text });
        }
        const seq = ++run.seq;
        let frame: string | undefined;
        for (const [res, selected] of clients) {
          if (selected === id) write(res, frame ??= encode({ type: 'progress', key, seq, event }));
        }
      },
      finish(status: Status, code?: string) {
        if (active.get(id) !== run) return;
        active.delete(id);
        publish({ ...summary, status, code });
      },
    };
  }

  function snapshot(id: string, page: HistoryPage) {
    const run = active.get(id);
    // A send still owns its messages during automatic compaction; a standalone compact has none.
    if (!run || page.paging.after || !run.messages.length) return;
    // The SDK can persist a batch of tool results later than its live events.
    // Replace just this turn, including the window before the user entry exists.
    const { ids } = page.paging;
    if (!ids.length || ids.at(-1) === run.previous) ids.push(`pending-${run.summary.key}`);
    else {
      const index = page.messages.findLastIndex(m => m.role === 'user');
      if (index >= 0) page.messages.length = index;
    }
    page.messages.push(...run.messages);
    return { key: run.summary.key, seq: run.seq };
  }
  return { begin, subscribe, snapshot, cursor, active, sync };
}
