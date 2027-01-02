import type { Routes } from './api.d.ts';
import { isHidden, leaveSite } from '../interface/index.ts';

type JsonPath = Exclude<keyof Routes, StreamPath>;

let csrfToken: string;
let authenticated = false;
let expiryTimer: ReturnType<typeof setTimeout>;
let expiresAt: number | undefined;
export function sessionExpiresAt() { return expiresAt; }
let signingOut = false;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sense-session') : null;
if (channel) channel.onmessage = (event: MessageEvent<unknown>) => {
  if (authenticated && event.data === 'logout') lock(true);
};

export function lock(signedOut = false) {
  clearTimeout(expiryTimer);
  authenticated = false;
  leaveSite(signedOut ? '/interface/login' : '/interface/login#expired');
}

interface Metric {
  id: string; route: string; outcome: string; ms: number; status: number;
  headersMs?: number; jsonMs?: number; fontMs?: number; fontBytes?: number;
}
const events: (Metric & {online: boolean; hidden: boolean; pageMs: number; retried?: boolean})[] = [];
let timer: ReturnType<typeof setTimeout> | undefined, sending = false;
function schedule(delay = 650) {
  if (!timer && authenticated && events.length && !sending) timer = setTimeout(flush, delay);
}
async function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (sending || !authenticated || !events.length) return;
  sending = true;
  const batch = events.splice(0, 16);
  let retry = false;
  try {
    const response = await fetch('../api/diagnostics', {
      method: 'POST', keepalive: true, signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(batch),
    });
    retry = response.status >= 500;
  } catch { retry = true; }
  finally {
    if (retry) {
      events.unshift(...batch.filter(event => !event.retried).map(event => ({ ...event, retried: true })));
      if (events.length > 64) events.length = 64;
    }
    sending = false;
    schedule(retry ? 5000 : 650);
  }
}
addEventListener('online', flush);
addEventListener('pagehide', flush);

function report(event: Metric) {
  if (!authenticated) return;
  if (events.length >= 64) events.shift();
  events.push({ ...event, online: navigator.onLine, hidden: isHidden(), pageMs: Math.round(performance.now()) });
  schedule();
}

export function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function traceStartup(failed = false) {
  const fonts = performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('.woff2'));
  report({ id: requestId(), route: 'me', outcome: failed ? 'render' : 'startup', status: 0,
    ms: performance.now(), fontMs: Math.max(0, ...fonts.map(font => font.duration)),
    fontBytes: fonts.reduce((sum, font) => sum + (font instanceof PerformanceResourceTiming ? font.transferSize : 0), 0) });
}

export async function readSession(signal = AbortSignal.timeout(15000)) {
  return requestJson('me', undefined, signal, state => {
    signal.throwIfAborted();
    if (typeof state?.authenticated !== 'boolean' || typeof state.csrfToken !== 'string' ||
      (state.authenticated && !Number.isFinite(state.expiresInMs))) throw new Error('DISCONNECTED');
    clearTimeout(expiryTimer);
    csrfToken = state.csrfToken;
    authenticated = state.authenticated;
    expiresAt = authenticated ? Date.now() + state.expiresInMs! : undefined;
    if (authenticated) expiryTimer = setTimeout(lock, state.expiresInMs);
  });
}

// Background reconciliation only. Never replay a mutation on a transport error.
export function nextReadDelay(previous = 1000) { return Math.min(previous * 2, 30000); }

export function requestJson<K extends JsonPath>(path: K, data: Routes[K][0], signal?: AbortSignal,
  apply?: (result: Routes[K][1], headers: Headers) => void): Promise<Routes[K][1]> {
  return perform(path, data, signal, async (response, stage) => {
    stage('parse');
    const result: Routes[K][1] = await response.json();
    stage('render');
    apply?.(result, response.headers);
    return result;
  });
}

// Only an explicit server response can establish rejection. A broken transport cannot.
export class RequestRejected extends Error {}

type StreamPath = 'send' | 'provider-login' | 'mcp/command' | `events?${string}`;
type Reader<T> = (response: Response, stage: (name: string) => void) => Promise<T>;
export function request<K extends JsonPath>(path: K, data: Routes[K][0], signal?: AbortSignal): Promise<Response>;
export function request<K extends StreamPath>(path: K, data: Routes[K][0], signal: AbortSignal | undefined,
  read: { stream(response: Response): Promise<Routes[K][1]> }): Promise<Routes[K][1]>;
export function request(path: keyof Routes, data: Routes[keyof Routes][0], signal?: AbortSignal,
  read?: {stream(response: Response): Promise<Routes[StreamPath][1]>}) {
  return perform(path, data, signal, async (response, stage) => {
    if (!read) return response;
    stage('stream');
    return read.stream(response);
  });
}

async function perform<T>(path: keyof Routes, data: Routes[keyof Routes][0], signal: AbortSignal | undefined, read: Reader<T>) {
  const binary = data instanceof Blob;
  const id = requestId();
  const route = path.split('?', 1)[0];
  const start = performance.now();
  let status = 0, headersMs: number | undefined, jsonMs: number | undefined, stage = 'network';
  const record = (outcome: string) => report({ id, route, outcome, status, headersMs, jsonMs, ms: performance.now() - start });
  const slow = route === 'events' ? undefined : setTimeout(() => record('slow'), 5000);
  const headers = { 'X-Request-ID': id };
  try {
    const response = await fetch('../api/' + path, data === undefined ? { signal, headers, cache: route === 'models' ? 'default' : 'no-store' } : {
      method: 'POST', signal, keepalive: path === 'settings',
      headers: { ...headers, 'Content-Type': binary ? 'application/octet-stream' : 'application/json', 'X-CSRF-Token': csrfToken },
      body: binary ? data : JSON.stringify(data),
    });
    status = response.status;
    headersMs = performance.now() - start;
    if (!response.ok) {
      stage = 'http';
      const { code }: {code: string} = await response.json();
      if (authenticated && (code === 'UNAUTHORIZED' || code === 'FORBIDDEN')) lock();
      throw new RequestRejected(code);
    }
    const result = await read(response, name => {
      if (name === 'render') jsonMs = performance.now() - start;
      stage = name;
    });
    const empty = route === 'models' && result && typeof result === 'object' && 'providers' in result &&
      Array.isArray(result.providers) && result.providers.length === 0;
    record(empty ? 'empty' : 'ok');
    return result;
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') stage = 'timeout';
    else if (error instanceof Error && error.name === 'AbortError') stage = 'abort';
    else if (stage === 'parse' && error instanceof TypeError) stage = 'network';
    record(stage);
    throw error;
  } finally { clearTimeout(slow); }
}

export async function logoutSite() {
  if (signingOut) return;
  signingOut = true;
  try {
    await request('logout', {}, AbortSignal.timeout(15000));
    channel?.postMessage('logout');
    lock(true);
  } finally {
    signingOut = false;
  }
}
