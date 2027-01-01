import type { History, Notification } from './api.d.ts';
import { request, requestJson } from './session.ts';
import { onVisible } from '../interface/index.ts';

// The server emits single-line JSON data frames and comment heartbeats. Use
// fetch so that expiry, diagnostics and the idle watchdog share our HTTP path.
export function eventFeed(receive: (event: Notification) => void, offline: (value: boolean) => void) {
  let cursor: string | undefined, selected: string | undefined, controller: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined, delay = 500, suspended = false;
  function close() {
    clearTimeout(retry);
    controller?.abort();
    controller = undefined;
  }
  async function connect() {
    close();
    if (!cursor || suspended) return;
    const current = controller = new AbortController();
    const params = new URLSearchParams({ cursor });
    if (selected) params.set('id', selected);
    let idle: ReturnType<typeof setTimeout> | undefined;
    function arm(ms: number) {
      clearTimeout(idle);
      idle = setTimeout(() => current.abort(new DOMException('Idle', 'TimeoutError')), ms);
    }
    arm(15000);
    try {
      await request(`events?${params}`, undefined, current.signal, {
        async stream(response) {
          if (!response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) throw new Error('DISCONNECTED');
          let buffer = '';
          for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
            arm(40000);
            const lines = (buffer + chunk).split('\n');
            buffer = lines.pop()!;
            for (const line of lines) {
              if (controller !== current) return;
              if (!line.startsWith('data: ')) continue;
              const event: Notification = JSON.parse(line.slice(6));
              if (event.type === 'sync') { delay = 500; offline(false); }
              if (event.type !== 'progress') cursor = event.cursor;
              receive(event);
            }
          }
          throw new Error('DISCONNECTED');
        },
      });
    } catch {
      if (controller !== current) return;
      offline(true);
      // A proxy may allow short requests but buffer or reject streaming.
      // Compare revisions during backoff; never re-submit or poll entire histories.
      if (delay >= 1000) {
        clearTimeout(idle);
        const fallback = controller = new AbortController();
        params.set('cursor', cursor);
        const signal = AbortSignal.any([fallback.signal, AbortSignal.timeout(10000)]);
        const sync = await requestJson(`changes?${params}`, undefined, signal).catch(() => null);
        if (controller !== fallback) return;
        if (sync) { cursor = sync.cursor; receive(sync); }
        if (controller !== fallback) return;
      }
      retry = setTimeout(connect, delay);
      delay = Math.min(10000, delay * 2);
    } finally { clearTimeout(idle); }
  }
  addEventListener('pagehide', () => { suspended = true; close(); });
  addEventListener('online', connect);
  onVisible(connect);
  return {
    get enabled() { return !!cursor; },
    watch(id?: string, initial?: string) {
      if (!initial && selected === id) return;
      cursor ??= initial;
      selected = id;
      void connect();
    },
    retry() {
      if (suspended) return;
      clearTimeout(retry);
      retry = setTimeout(connect, 2500);
    },
    resume() { suspended = false; void connect(); },
  };
}

// A snapshot and its sequence are taken together. Buffer only while crossing
// that boundary; if a gap remains, get another snapshot rather than appending
// text out of order. Only the selected conversation receives detail events.
type Delta = Extract<Notification, { type: 'progress' }>;
export function progressBuffer(apply: (delta: Delta) => void) {
  let position: History['live'];
  let queued: Delta[] = [];
  let overflow = false;
  function push(delta: Delta, loading: boolean) {
    if (loading) {
      if (queued.length < 512) queued.push(delta);
      else overflow = true;
      return true;
    }
    if (!position || delta.key !== position.key || delta.seq > position.seq + 1) return false;
    if (delta.seq > position.seq) {
      apply(delta);
      position.seq = delta.seq;
    }
    return true;
  }
  return {
    push,
    matches(key: string, seq: number) { return position?.key === key && position.seq === seq; },
    reset() { position = undefined; queued = []; overflow = false; },
    snapshot(page?: History) {
      if (page) position = page.live && { ...page.live };
      const pending = queued, missed = overflow;
      queued = [];
      overflow = false;
      return !missed && pending.every(event => push(event, false));
    },
  };
}
