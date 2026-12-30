import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Chat, ChatSummary, Activity, HistoryPage } from '../adapter/index.ts';
import { i18n } from './i18n.ts';
import { createServer } from 'node:http';
import { contentPolicy, createAssets } from './assets.ts';
import { catalogCache } from './catalog.ts';
import { realpath, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { projectRoot } from './project.js';
import { loadConfig } from './config.ts';
import { openPreferences } from './preferences.ts';
import { openDatabase } from './database.ts';
import { createPrompts, validPrompt } from './prompts.ts';
import { createSearch } from './search.ts';
import { createUploads } from './uploads.ts';
import { diagnostics } from './diagnostics.ts';
import { createAccess } from './access.ts';
import { body, json } from './http.ts';
import { acquireInstance } from './instance.ts';

type Config = Awaited<ReturnType<typeof loadConfig>>;
export type ChatEvent = Activity | {type: 'chat'; id: string} | {type: 'delta'; text: string}
  | ({type: 'end'; status: Awaited<ReturnType<Chat['send']>>} & Pick<Chat, 'model' | 'thinking'> & HistoryPage);

const statusCodes: Record<string, number> = { INVALID_INPUT: 400, NOT_FOUND: 404, BUSY: 409, NO_MODEL: 409, MODEL_UNAVAILABLE: 409, CLOSED: 409, SKILL_UNAVAILABLE: 422, SKILL_CHANGED: 409, SKILL_SETTINGS: 503, SKILL_CONFLICT: 409, SKILL_INTERRUPTED: 409, SEND_FAILED: 502 };

function authority(address: string, port: number) {
  const host = address.includes(':') ? `[${address}]` : address;
  return port === 80 ? host : `${host}:${port}`;
}

function allowedRequest(req: IncomingMessage) {
  const { localAddress, localPort } = req.socket;
  const { host, origin } = req.headers;
  if (!localAddress || !localPort) return false;
  const address = localAddress.replace(/^::ffff:(?=\d+\.)/, '');
  const loopback = address === '127.0.0.1' || address === '::1';
  const validHost = host === authority(address, localPort) || (loopback && host === authority('localhost', localPort));
  return validHost && (!origin || origin === `http://${host}`) && req.headers['sec-fetch-site'] !== 'cross-site';
}

export async function createSite({ defaultWorkspace, dataDir }: Pick<Config, 'defaultWorkspace' | 'dataDir'>) {
  const workspace = await realpath(defaultWorkspace);
  if (!(await stat(workspace)).isDirectory()) throw new Error(i18n.server.invalidDirectory);
  const {
    ChatError, searchSources, checkModel, validModel, validThinking, createChat, openChat, listChats,
    getCatalog, markdownScripts, setProviderKey, setDefaultModel, logoutProvider, updateProviderCatalog,
  } = await import('../adapter/index.ts');
  const { createLogins } = await import('./login.ts');
  const assets = createAssets(markdownScripts);
  const catalog = catalogCache(() => getCatalog(workspace));
  const logins = createLogins(catalog.invalidate, workspace);
  const branches = new Map<string, Promise<string>>();
  // A preview has a reserved ID but owns no uploads, prompts or durable history.
  const previews = new Map<string, { source: string; tokens: string[]; token: string }>();
  // Correlate a lost stream with one send, not with the conversation or its text.
  // Only keep identifiers and outcomes; losing a receipt means unknown, not failed.
  type Receipt = { id: string; status: 'running' | 'failed' | Awaited<ReturnType<Chat['send']>> };
  // A reservation prevents duplicate requests without publishing an unaccepted chat.
  const preparing = new Map<string, Promise<void>>();
  const pendingDrafts = new Set<string>();
  const activeSends = new Map<string, Receipt>();
  const recentSends = new Map<string, Receipt>();
  const running = new Map<string, ChatSummary>();
  const idle = new Map<Chat, NodeJS.Timeout>();
  function releaseLater(chat: Chat) {
    clearTimeout(idle.get(chat));
    if (chat.busy) return idle.delete(chat);
    idle.set(chat, setTimeout(() => {
      idle.delete(chat);
      if (!chat.busy) {
        previews.delete(chat.id);
        chat.close().catch(() => console.error(i18n.server.releaseFailed));
      }
    }, 300_000).unref());
  }

  async function route(req: IncomingMessage, res: ServerResponse, trace: ReturnType<typeof log.track>) {
    if (!allowedRequest(req)) {
      return json(res, 403, { code: 'FORBIDDEN' });
    }
    const { pathname, searchParams } = new URL(req.url!, 'http://localhost');
    if (req.method === 'GET' && assets.isPublic(pathname)) return assets.serve(pathname, res);
    if (await access.handle(req, res, pathname)) return;
    trace?.authorized();
    if (req.method === 'POST' && pathname === '/api/diagnostics') return log.receive(req, res);
    if (req.method === 'GET' && !pathname.startsWith('/api/')) return assets.serve(pathname, res, req.headers['sec-fetch-dest'] === 'document');
    if (req.method === 'POST' && pathname === '/api/upload') return uploads.upload(req, res, searchParams);
    if (req.method === 'GET' && pathname === '/api/preview') return uploads.preview(res, searchParams.get('token'));
    if (pathname === '/api/prompt') return prompts.handle(req, res, searchParams);
    if (pathname === '/api/settings' || pathname === '/api/avatar' || pathname === '/api/default-thinking') {
      return preferences(req, res, pathname, searchParams);
    }
    if (req.method === 'GET' && pathname === '/api/models') {
      return catalog.send(req, res);
    }
    if (req.method === 'POST' && pathname === '/api/provider-catalog') {
      const data = await body(req);
      if (!data) throw new ChatError('INVALID_INPUT', 'provider');
      try { await updateProviderCatalog(workspace, data); }
      finally { catalog.invalidate(); }
      return catalog.send(req, res);
    }
    if (req.method === 'POST' && pathname === '/api/provider-login') {
      return logins.start(await body(req) ?? {}, res);
    }
    if (req.method === 'POST' && pathname === '/api/provider-answer') {
      const { id, value } = await body(req) ?? {};
      logins.answer(id, value);
      return json(res, 200, { accepted: true });
    }
    if (req.method === 'POST' && ['/api/provider-key', '/api/default-model', '/api/provider-logout'].includes(pathname)) {
      const data = await body(req);
      if (typeof data?.provider !== 'string') throw new ChatError('INVALID_INPUT', 'provider');
      if (pathname === '/api/provider-key') {
        if (data.key !== null && typeof data.key !== 'string') throw new ChatError('INVALID_INPUT', 'provider');
        await setProviderKey(data.provider, data.key);
      } else if (pathname === '/api/provider-logout') await logoutProvider(data.provider);
      else {
        if (!validModel(data)) throw new ChatError('INVALID_INPUT', 'defaultModel');
        await setDefaultModel(workspace, data);
      }
      catalog.invalidate();
      return catalog.send(req, res);
    }
    if (req.method === 'POST' && pathname === '/api/search') {
      const query = (await body(req, 8192))?.query;
      if (typeof query !== 'string' || !query.trim() || query.length > 512) throw new ChatError('INVALID_INPUT', 'history');
      const { hits, partial } = await search(query);
      if (partial) res.setHeader('X-Search-Partial', '1');
      return json(res, 200, hits);
    }
    if (req.method === 'POST' && pathname === '/api/branch') {
      const { id, turn, title, key } = await body(req, 4096) ?? {};
      if (typeof id !== 'string' || !id || typeof turn !== 'string' || !/^[\w-]{1,128}$/.test(turn) ||
          typeof title !== 'string' || !title.trim() || title.length > 128 || !title.isWellFormed() ||
          typeof key !== 'string' || !/^[a-f0-9-]{32,36}$/.test(key)) throw new ChatError('INVALID_INPUT', 'create');
      if (previews.has(id)) throw new ChatError('BUSY', 'create');
      const token = JSON.stringify([id, turn, key]);
      const create = async () => {
        const source = await openChat(workspace, id);
        try {
          const page = source.history({ limit: 1, around: turn });
          if (page?.paging.ids[0] !== turn || page.messages[0]?.role !== 'user') throw new ChatError('NOT_FOUND', 'create');
          const tokens = page.messages[0].attachments?.map(file => file.token) ?? [];
          if (!await uploads.resolve(tokens, id)) throw new ChatError('INVALID_INPUT', 'create');
          const fork = await source.branch(turn, title.trim().replace(/\s+/g, ' '));
          try {
            const earlier = fork.history().flatMap(m => m.attachments?.map(file => file.token) ?? []);
            previews.set(fork.id, { source: source.id, tokens: [...earlier, ...tokens], token });
            return fork.id;
          } finally { releaseLater(fork); }
        } finally { releaseLater(source); }
      };
      if (!branches.has(token)) {
        const pending = create().catch(error => { branches.delete(token); throw error; });
        branches.set(token, pending);
        setTimeout(() => { if (branches.get(token) === pending) branches.delete(token); }, 240_000).unref();
      }
      const fork = await openChat(workspace, (await branches.get(token))!);
      try { return json(res, 200, { id: fork.id, ...fork.history({}) }); }
      finally { releaseLater(fork); }
    }
    if (req.method === 'POST' && pathname === '/api/rename') {
      const { id, title } = await body(req, 4096) ?? {};
      if (typeof id !== 'string' || typeof title !== 'string') throw new ChatError('INVALID_INPUT', 'history');
      const chat = await openChat(workspace, id);
      try {
        await chat.rename(title);
        return json(res, 200, { title: title.trim() });
      } finally { releaseLater(chat); }
    }
    if (req.method === 'GET' && pathname === '/api/chats') {
      const chats = new Map((await listChats(workspace)).map(row => [row.id, row]));
      for (const [id, row] of running) chats.set(id, { ...row, title: chats.get(id)?.title || row.title, busy: true });
      return json(res, 200, { workspace, name: basename(workspace) || workspace,
        chats: [...chats.values()].sort((a, b) => b.updatedAt - a.updatedAt) });
    }
    if (req.method === 'GET' && pathname === '/api/chat') {
      const limit = Number(searchParams.get('limit') ?? 20);
      const cursors = ['before', 'after', 'around'].filter(key => searchParams.has(key));
      const cursor = cursors[0];
      if (!Number.isInteger(limit) || limit < 1 || limit > 50 || cursors.length > 1 ||
          (cursor && !/^[\w-]{1,128}$/.test(searchParams.get(cursor) ?? ''))) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = await openChat(workspace, searchParams.get('id') ?? '');
      try {
        const page = chat.history(cursor ? { limit, [cursor]: searchParams.get(cursor) } : { limit });
        if (!page) return json(res, 404, { code: 'NOT_FOUND' });
        return json(res, 200, { busy: chat.busy, model: chat.model, thinking: chat.thinking, ...page });
      } finally { releaseLater(chat); }
    }
    if (req.method === 'GET' && pathname === '/api/send') {
      const key = searchParams.get('key') ?? '';
      await preparing.get(key);
      return json(res, 200, activeSends.get(key) ?? recentSends.get(key) ?? { status: 'unknown' });
    }
    if (req.method !== 'POST' || !['/api/send', '/api/stop'].includes(pathname)) {
      return json(res, 404, { code: 'NOT_FOUND' });
    }
    const { id, key, text, model, thinking, initialPrompt, attachments = [] } = await body(req) ?? {};
    const send = pathname === '/api/send';
    if (key !== undefined && (typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key))) {
      return json(res, 400, { code: 'INVALID_INPUT' });
    }
    const validId = (send && id === null) || (typeof id === 'string' && id.length > 0);
    const invalidPrompt = initialPrompt !== undefined && (!send || id !== null || !validPrompt(initialPrompt));
    if ((thinking !== undefined && !validThinking(thinking)) || invalidPrompt || !validId) {
      return json(res, 400, { code: 'INVALID_INPUT' });
    }
    const message = typeof text === 'string' ? text : '';
    const selection = validModel(model) ? model : null;
    if (send) {
      if (typeof text !== 'string' || (!message.trim() && !(Array.isArray(attachments) && attachments.length)) ||
          (model != null && !selection)) return json(res, 400, { code: 'INVALID_INPUT' });
      await checkModel(selection);
    }
    const preview = typeof id === 'string' ? previews.get(id) : undefined;
    if (preview && (!Array.isArray(attachments) || attachments.some(token => !preview.tokens.includes(token)))) {
      return json(res, 400, { code: 'INVALID_INPUT' });
    }
    const batch = await uploads.resolve(attachments, preview?.source ?? id);
    if (preview && previews.get(id!) !== preview) return json(res, 409, { code: 'BUSY' });
    if (!batch) return json(res, 400, { code: 'INVALID_INPUT' });
    if (!send) {
      const chat = await openChat(workspace, id!);
      try {
        await chat.stop();
        return json(res, 200, { id, busy: chat.busy });
      } finally { releaseLater(chat); }
    }
    const draft = id === null ? batch.chat : null;
    if ((draft && pendingDrafts.has(draft)) || (key && (preparing.has(key) || activeSends.has(key) || recentSends.has(key)))) {
      return json(res, 409, { code: 'BUSY' });
    }
    const admission = Promise.withResolvers<void>();
    if (key) preparing.set(key, admission.promise);
    if (draft) pendingDrafts.add(draft);
    try {
      const chat = id === null ? await createChat(workspace, batch.chat ?? undefined) : await openChat(workspace, id);
      const receipt: Receipt = { id: chat.id, status: 'running' };
      let accepted = false;
      const push = (event: ChatEvent) => {
        if (accepted && !res.destroyed) res.write(JSON.stringify(event) + '\n');
      };
      const accept = (publish: () => void) => {
        if (accepted) return;
        if (draft || initialPrompt || preview) {
          database.exec('SAVEPOINT accept_send');
          try {
            if (draft && !uploads.claim(draft)) throw new ChatError('BUSY', 'send');
            if (initialPrompt) prompts.forSend(chat.id, initialPrompt);
            if (preview) {
              uploads.inherit(preview.source, chat.id, preview.tokens);
              prompts.inherit(preview.source, chat.id);
            }
            publish();
            database.exec('RELEASE accept_send');
          } catch (error) {
            database.exec('ROLLBACK TO accept_send; RELEASE accept_send');
            throw error;
          }
        }
        if (preview) previews.delete(chat.id);
        accepted = true;
        if (key) activeSends.set(key, receipt);
        admission.resolve();
        running.set(chat.id, { id: chat.id, title: (message.trim() || batch.files[0].name).slice(0, 64), updatedAt: Date.now() });
        // Transport failure after RELEASE is not a rejected admission. The
        // receipt still lets a reconnecting client recover the accepted send.
        if (!res.destroyed) {
          try {
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
            push({ type: 'chat', id: chat.id });
          } catch { res.destroy(); }
        }
      };
      let ownsPreview = false;
      try {
        if (chat.busy || previews.get(chat.id) !== preview) return json(res, 409, { code: 'BUSY' });
        ownsPreview = !!preview;
        const instructions = prompts.preview(preview?.source ?? chat.id, initialPrompt);
        const status = await chat.send(message, delta => push({ type: 'delta', text: delta }), selection,
          instructions, batch.files, thinking, push, accept);
        if (!accepted) throw new ChatError('SEND_FAILED', 'send');
        receipt.status = status;
        push({ type: 'end', status, model: chat.model, thinking: chat.thinking, ...chat.history({})! });
        res.end();
      } finally {
        if (accepted) {
          running.delete(chat.id);
          if (key) {
            activeSends.delete(key);
            if (receipt.status === 'running') receipt.status = 'failed';
            recentSends.set(key, receipt);
            if (recentSends.size > 128) recentSends.delete(recentSends.keys().next().value!);
          }
        }
        if (!accepted && (id === null || ownsPreview) && !chat.busy) {
          if (preview) {
            previews.delete(chat.id);
            branches.delete(preview.token);
          }
          clearTimeout(idle.get(chat));
          idle.delete(chat);
          await chat.close();
        } else releaseLater(chat);
      }
    } finally {
      if (draft) pendingDrafts.delete(draft);
      if (key) preparing.delete(key);
      admission.resolve();
    }
  }

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', contentPolicy());
    const trace = log.track(req, res);
    route(req, res, trace).catch((err: unknown) => {
      const code = err instanceof ChatError ? err.code : 'SERVER_ERROR';
      trace?.failed(err, code);
      if (res.destroyed) return;
      if (res.headersSent) res.end(JSON.stringify({ type: 'error', code }) + '\n');
      else json(res, statusCodes[code] || 500, { code });
    });
  });
  const database = await openDatabase(dataDir);
  const log = await diagnostics(dataDir);
  const search = createSearch(database, () => searchSources(workspace));
  let access: ReturnType<typeof createAccess>, prompts: ReturnType<typeof createPrompts>;
  let preferences: Awaited<ReturnType<typeof openPreferences>>, uploads: Awaited<ReturnType<typeof createUploads>>;
  try {
    preferences = await openPreferences(dataDir, database, validThinking);
    try { access = createAccess(database); }
    catch (error) { throw new Error(i18n.access.storage, { cause: error }); }
    const hasChat = async (id: string) => running.has(id) || (await listChats(workspace)).some(chat => chat.id === id);
    prompts = createPrompts(database, workspace, hasChat);
    uploads = await createUploads(database, dataDir, workspace, hasChat);
  } catch (error) {
    database.close();
    throw error;
  }
  server.once('listening', () => access.start(code => server.emit('setupCode', code)));
  server.once('close', () => {
    database.close();
    for (const [chat, timer] of idle) {
      clearTimeout(timer);
      if (!chat.busy) {
        previews.delete(chat.id);
        chat.close().catch(() => console.error(i18n.server.releaseFailed));
      }
    }
    idle.clear();
  });
  return server;
}

async function listen(config: Config) {
  const { host, port } = config;
  const server = await createSite(config);
  if (import.meta.main) server.once('setupCode', (code: string) => console.error(i18n.access.installCode(code)));
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve(undefined);
      });
    });
  } catch (cause) {
    await new Promise(resolve => server.close(resolve));
    const error = cause as NodeJS.ErrnoException;
    const address = authority(host, port);
    throw new Error(error.code === 'EADDRINUSE' ? i18n.server.occupied(address) : i18n.server.bind(address, String(error.code)));
  }
  return server;
}

export async function startSite(root = projectRoot) {
  const release = await acquireInstance(root);
  try {
    const server = await listen(await loadConfig(root));
    server.once('close', release);
    return server;
  } catch (error) {
    release();
    throw error;
  }
}

if (import.meta.main) {
  try {
    const server = await startSite();
    const address = server.address();
    if (address && typeof address !== 'string') console.log(i18n.server.listening(authority(address.address, address.port)));
  } catch (error) {
    console.error(i18n.server.failed(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  }
}
