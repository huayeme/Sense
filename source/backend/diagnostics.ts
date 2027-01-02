import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { i18n } from './i18n.ts';
import { readJson, isRecord, json } from './http.ts';

const routes = new Set('me setup login logout settings advanced avatar default-thinking rename branch search prompt mcp mcp/reload mcp/command extensions extensions/reload skill skills skills/reload templates templates/reload models chats chat events changes compact upload preview send stop provider-login provider-answer provider-key provider-logout provider-catalog default-model'.split(' '));
const outcomes = new Set('ok slow timeout abort network http parse render stream empty startup'.split(' '));
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const duration = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86400000 ? Math.round(value) : undefined;

function clientEvent(event: unknown) {
  if (!isRecord(event) || !validId(event.id) || typeof event.route !== 'string' || !routes.has(event.route) || typeof event.outcome !== 'string' || !outcomes.has(event.outcome)) return;
  const { id, route, outcome, status, online, hidden } = event;
  if (typeof status !== 'number' || !Number.isInteger(status) || status < 0 || status > 599 || typeof online !== 'boolean' || typeof hidden !== 'boolean') return;
  const result: Record<string, unknown> = { source: 'browser', id, route, outcome, status, online, hidden };
  for (const field of ['ms', 'headersMs', 'jsonMs', 'fontMs', 'fontBytes', 'pageMs']) result[field] = duration(event[field]);
  if (result.ms !== undefined) return result;
}

function reason(error: unknown) {
  const cause = (error instanceof Error ? error.cause ?? error : error) as NodeJS.ErrnoException & {cause?: NodeJS.ErrnoException};
  if (!cause) return;
  if (typeof cause.message === 'string' && cause.message.includes('requires a device ID (UUID)')) return 'MISSING_DEVICE_ID';
  if (cause.name === 'TimeoutError') return 'TIMEOUT';
  if (cause.name === 'AbortError') return 'ABORT';
  if (cause instanceof SyntaxError) return 'PARSE';
  const code = cause.cause?.code ?? cause.code;
  if (['ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'EADDRINUSE', 'ERR_SQLITE_ERROR', 'UND_ERR_CONNECT_TIMEOUT'].includes(code ?? '')) return code;
}

export async function diagnostics(dataDir: string) {
  const folder = join(dataDir, 'logs');
  const path = join(folder, 'requests.jsonl');
  let warned = false;
  function warn() {
    if (!warned) console.error(i18n.server.logFailed);
    warned = true;
  }
  let enabled = false;
  try {
    await mkdir(folder, { mode: 0o700, recursive: true });
    enabled = (await lstat(folder)).isDirectory();
    if (!enabled) warn();
  } catch { warn(); }
  let writing = false;
  const queue: string[] = [];
  async function flush() {
    writing = true;
    try {
      while (queue.length) {
        const batch = queue.splice(0, 64).join('');
        const file = await open(path, constants.O_APPEND | constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
        try {
          const info = await file.stat();
          if (!info.isFile() || info.nlink !== 1) return warn();
          await file.writeFile(batch);
          if (info.size + batch.length >= 5 * 1024 * 1024) await rename(path, path + '.1');
          warned = false;
        } finally { await file.close(); }
      }
    } catch { warn(); } finally { writing = false; }
  }
  function write(event: object) {
    if (!enabled) return;
    if (queue.length >= 1024) return warn();
    queue.push(JSON.stringify({ time: new Date().toISOString(), ...event }) + '\n');
    if (!writing) void flush();
  }
  function track(req: IncomingMessage, res: ServerResponse) {
    const pathname = req.url!.split('?', 1)[0];
    const route = pathname.startsWith('/api/') ? pathname.slice(5) : '';
    if (!routes.has(route) && !pathname.endsWith('.woff2')) return;
    const id = validId(req.headers['x-request-id']) ? req.headers['x-request-id'] : randomBytes(16).toString('hex');
    res.setHeader('X-Request-ID', id);
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    const info: Record<string, unknown> = { source: 'server', id, route: routes.has(route) ? route : 'font', method: req.method };
    const timer = route === 'events' ? undefined : setTimeout(() => write({ ...info, outcome: 'pending', ms: elapsed() }), 5000).unref();
    res.once('close', () => {
      clearTimeout(timer);
      const outcome = !res.writableFinished ? 'disconnected' : info.code || res.statusCode >= 400 ? 'error' : 'ok';
      write({ ...info, outcome, status: res.headersSent ? res.statusCode : 0, ms: elapsed() });
    });
    return {
      authorized() { info.authMs = elapsed(); },
      failed(error: unknown, code: string) { info.code = code; info.reason = reason(error); },
    };
  }
  async function receive(req: IncomingMessage, res: ServerResponse) {
    const events = await readJson(req, 8192);
    const rows = Array.isArray(events) && events.length <= 16 ? events.map(clientEvent) : null;
    if (!rows?.length || !rows.every(row => !!row)) return json(res, 400, { code: 'INVALID_INPUT' });
    rows.forEach(write);
    res.writeHead(204);
    res.end();
  }
  return { track, receive };
}
