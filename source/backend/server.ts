import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createEvents } from './events.ts';
import type { Chat, Activity, HistoryPage } from '../adapter/index.ts';
import { i18n } from './i18n.ts';
import { createServer } from 'node:http';
import { contentPolicy, createAssets, type UiSnapshot } from './assets.ts';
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
  | ({type: 'end'; status: Awaited<ReturnType<Chat['send']>>} & Pick<Chat, 'model' | 'thinking' | 'usage'> & HistoryPage);

const statusCodes: Record<string, number> = {
  INVALID_INPUT: 400, NOT_FOUND: 404, BUSY: 409, NO_MODEL: 409, MODEL_UNAVAILABLE: 409, CLOSED: 409, SEND_FAILED: 502,
  NOTHING_TO_COMPACT: 409, ALREADY_COMPACTED: 409, COMPACT_FAILED: 502,
};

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

export async function createSite({ defaultWorkspace, dataDir }: Pick<Config, 'defaultWorkspace' | 'dataDir'>, snapshot?: UiSnapshot) {
  const workspace = await realpath(defaultWorkspace);
  if (!(await stat(workspace)).isDirectory()) throw new Error(i18n.server.invalidDirectory);
  const {
    ChatError, searchSources, checkModel, validModel, validThinking, createChat, openChat, listChats, projectTrusted,
    readAdvanced, writeAdvanced, mcpSettings, getSkillCatalog, setSkillEnabled, previewSkills, getExtensionCatalog, setExtensionEnabled,
    listTemplates, createTemplate, getCatalog, markdownScripts, setProviderKey, setDefaultModel, logoutProvider, updateProviderCatalog,
  } = await import('../adapter/index.ts');
  const { createLogins } = await import('./login.ts');
  const assets = createAssets(markdownScripts, snapshot);
  const catalog = catalogCache(() => getCatalog(workspace));
  const logins = createLogins(catalog.invalidate, workspace);
  const branches = new Map<string, Promise<string>>();
  // Correlate a lost stream with one send, not with the conversation or its text.
  // Only keep identifiers and outcomes; losing a receipt means unknown, not failed.
  type Receipt = { id: string; status: 'running' | 'failed' | Awaited<ReturnType<Chat['send']>> };
  const activeSends = new Map<string, Receipt>();
  const recentSends = new Map<string, Receipt>();
  const events = createEvents();
  const idle = new Map<Chat, NodeJS.Timeout>();
  function releaseLater(chat: Chat) {
    clearTimeout(idle.get(chat));
    if (chat.busy) return idle.delete(chat);
    idle.set(chat, setTimeout(() => {
      idle.delete(chat);
      if (!chat.busy) chat.close().catch(() => console.error(i18n.server.releaseFailed));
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
    if (pathname === '/api/mcp' && req.method === 'POST') {
      return json(res, 200, await mcpSettings(workspace, await body(req) ?? {}));
    }
    if ((pathname === '/api/mcp' && req.method === 'GET') || (pathname === '/api/mcp/reload' && req.method === 'POST')) {
      const id = searchParams.get('id');
      if (id === '' || (!id && req.method === 'POST')) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = id ? await openChat(workspace, id) : null;
      try {
        const connections = chat ? await chat.mcp(req.method === 'POST') : undefined;
        return json(res, 200, { ...await mcpSettings(workspace), connections });
      } finally { if (chat) releaseLater(chat); }
    }
    if (pathname === '/api/mcp/command' && req.method === 'POST') {
      const { id, action, name } = await body(req) ?? {};
      if (typeof id !== 'string' || !id || typeof name !== 'string' ||
          (action !== 'login' && action !== 'logout' && action !== 'reconnect')) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = await openChat(workspace, id);
      try { return await logins.stream(res, interaction => chat.mcpCommand(action, name, interaction)); }
      finally { releaseLater(chat); }
    }
    if ((pathname === '/api/skills' || pathname === '/api/extensions') && req.method === 'POST') {
      const { path, enabled } = await body(req) ?? {};
      if (typeof path !== 'string' || typeof enabled !== 'boolean') return json(res, 400, { code: 'INVALID_INPUT' });
      const catalog = pathname === '/api/skills' ? (await setSkillEnabled(workspace, path, enabled)).skills
        : await setExtensionEnabled(workspace, path, enabled);
      return json(res, 200, catalog);
    }
    if ((pathname === '/api/extensions' && req.method === 'GET') || (pathname === '/api/extensions/reload' && req.method === 'POST')) {
      const id = searchParams.get('id');
      const reload = req.method === 'POST';
      if (id === '' || (reload && !id)) return json(res, 400, { code: 'INVALID_INPUT' });
      // Listing configuration alone must not execute extension code.
      const chat = id ? await openChat(workspace, id) : null;
      try {
        const loaded = chat ? await chat.extensions(reload) : { extensions: [], diagnostics: [] };
        return json(res, 200, { catalog: await getExtensionCatalog(workspace), ...loaded });
      } finally { if (chat) releaseLater(chat); }
    }
    if ((['/api/skills', '/api/skill'].includes(pathname) && req.method === 'GET') || (pathname === '/api/skills/reload' && req.method === 'POST')) {
      const id = searchParams.get('id');
      const path = pathname === '/api/skill' ? searchParams.get('path') : undefined;
      const reload = req.method === 'POST';
      if (id === '' || path === null || path === '' || (reload && !id)) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = id ? await openChat(workspace, id) : null;
      try {
        if (path !== undefined) return json(res, 200, chat ? await chat.skill(path) : await previewSkills(workspace, path));
        const loaded = chat ? await (reload ? chat.refreshSkills() : chat.skills()) : await previewSkills(workspace);
        const { skills: catalog } = await getSkillCatalog(workspace);
        return json(res, 200, { catalog, ...loaded });
      } finally { if (chat) releaseLater(chat); }
    }
    if (pathname === '/api/templates' && req.method === 'POST') {
      const { name, markdown } = await body(req) ?? {};
      if (!await createTemplate(name, markdown)) return json(res, 409, { code: 'TEMPLATE_EXISTS' });
      return json(res, 201, { ok: true });
    }
    if ((pathname === '/api/templates' && req.method === 'GET') || (pathname === '/api/templates/reload' && req.method === 'POST')) {
      const id = searchParams.get('id');
      if (id === null && req.method === 'GET') return json(res, 200, await listTemplates(workspace));
      if (!id) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = await openChat(workspace, id);
      try { return json(res, 200, await chat.templates(req.method === 'POST')); }
      finally { releaseLater(chat); }
    }
    if (pathname === '/api/prompt') return prompts.handle(req, res, searchParams);
    if (pathname === '/api/advanced') {
      if (req.method === 'GET') return json(res, 200, readAdvanced());
      if (req.method !== 'POST') return json(res, 405, { code: 'INVALID_INPUT' });
      const next = writeAdvanced(await body(req, 4096));
      return next ? json(res, 200, next) : json(res, 400, { code: 'INVALID_INPUT' });
    }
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
      const { id, turn, title, key, position = 'before' } = await body(req, 4096) ?? {};
      if ((position !== 'before' && position !== 'at') || typeof id !== 'string' || !id || typeof turn !== 'string' || !/^[\w-]{1,128}$/.test(turn) ||
          typeof title !== 'string' || !title.trim() || title.length > 128 || !title.isWellFormed() ||
          typeof key !== 'string' || !/^[a-f0-9-]{32,36}$/.test(key)) throw new ChatError('INVALID_INPUT', 'create');
      const token = JSON.stringify([id, turn, position, key]);
      const create = async () => {
        const source = await openChat(workspace, id);
        try {
          const page = source.history({ limit: 1, around: turn });
          if (page?.paging.ids[0] !== turn || page.messages[0]?.role !== 'user') throw new ChatError('NOT_FOUND', 'create');
          const tokens = page.messages[0].attachments?.map(file => file.token) ?? [];
          if (!await uploads.resolve(tokens, id)) throw new ChatError('INVALID_INPUT', 'create');
          const fork = await source.branch(turn, title.trim().replace(/\s+/g, ' '), position);
          try {
            const earlier = fork.history().flatMap(m => m.attachments?.map(file => file.token) ?? []);
            uploads.inherit(source.id, fork.id, position === 'at' ? earlier : [...earlier, ...tokens]);
            prompts.inherit(source.id, fork.id);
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
      try { return json(res, 200, { id: fork.id, usage: fork.usage, ...fork.history({}) }); }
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
    if (req.method === 'GET' && pathname === '/api/events') return events.subscribe(res, searchParams);
    if (req.method === 'GET' && pathname === '/api/changes') return json(res, 200, events.sync(searchParams));
    if (req.method === 'GET' && pathname === '/api/chats') {
      const cursor = events.cursor();
      const chats = new Map((await listChats(workspace)).map(row => [row.id, row]));
      for (const [id, { summary }] of events.active) chats.set(id, {
        id, updatedAt: summary.updatedAt, title: chats.get(id)?.title || summary.title || '', busy: true,
      });
      return json(res, 200, { cursor, workspace, projectTrusted, name: basename(workspace) || workspace,
        chats: [...chats.values()].sort((a, b) => b.updatedAt - a.updatedAt) });
    }
    if (req.method === 'GET' && pathname === '/api/chat') {
      const limit = searchParams.has('limit') ? Number(searchParams.get('limit')) : undefined;
      const cursors = ['before', 'after', 'around', 'since'].filter(key => searchParams.has(key));
      const cursor = cursors[0];
      if ((limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 50)) || cursors.length > 1 ||
          (cursor && !/^[\w-]{1,128}$/.test(searchParams.get(cursor) ?? ''))) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = await openChat(workspace, searchParams.get('id') ?? '');
      try {
        const page = chat.history(cursor ? { limit, [cursor]: searchParams.get(cursor) } : { limit });
        if (!page) return json(res, 404, { code: 'NOT_FOUND' });
        const live = cursor === 'before' ? undefined : events.snapshot(chat.id, page);
        // Match the task list: an MCP command or resource reload can occupy the engine without a chat task.
        return json(res, 200, { busy: events.active.has(chat.id), compaction: chat.compaction, model: chat.model, thinking: chat.thinking, usage: chat.usage, live, ...page });
      } finally { releaseLater(chat); }
    }
    if (req.method === 'POST' && pathname === '/api/compact') {
      const { id, focus } = await body(req) ?? {};
      if (typeof id !== 'string' || !id || (focus !== undefined && typeof focus !== 'string')) return json(res, 400, { code: 'INVALID_INPUT' });
      const chat = await openChat(workspace, id);
      try {
        if (chat.busy) throw new ChatError('BUSY', 'compact');
        const run = events.begin(chat, randomUUID());
        try {
          const status = await chat.compact(focus);
          run.finish(status);
          return json(res, 200, { status, usage: chat.usage });
        } catch (error) {
          run.finish('failed', error instanceof ChatError ? error.code : 'SERVER_ERROR');
          throw error;
        }
      } finally { releaseLater(chat); }
    }
    if (req.method === 'GET' && pathname === '/api/send') {
      const key = searchParams.get('key') ?? '';
      return json(res, 200, activeSends.get(key) ?? recentSends.get(key) ?? { status: 'unknown' });
    }
    if (req.method !== 'POST' || !['/api/send', '/api/stop'].includes(pathname)) {
      return json(res, 404, { code: 'NOT_FOUND' });
    }
    const { id, key, text, model, thinking, initialPrompt, attachments = [], detached } = await body(req) ?? {};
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
    const batch = await uploads.resolve(attachments, id);
    if (!batch) return json(res, 400, { code: 'INVALID_INPUT' });
    const draft = id === null && batch.chat;
    if (draft && !uploads.claim(draft)) return json(res, 409, { code: 'BUSY' });
    let chat;
    try {
      chat = id === null ? await createChat(workspace, batch.chat ?? undefined) : await openChat(workspace, id);
    } catch (error) {
      if (draft) uploads.release(draft);
      throw error;
    }
    try {
      if (!send) {
        await chat.stop();
        return json(res, 200, { id, busy: chat.busy });
      }
      if (chat.busy || (key && (activeSends.has(key) || recentSends.has(key)))) return json(res, 409, { code: 'BUSY' });
      const instructions = prompts.forSend(chat.id, initialPrompt);
      const cursor = events.cursor();
      const run = events.begin(chat, key ?? randomUUID(), { text: message, files: batch.files });
      const receipt: Receipt = { id: chat.id, status: 'running' };
      if (key) activeSends.set(key, receipt);
      // Older clients consume this request as NDJSON. New views follow /events independently.
      const push = (event: ChatEvent) => {
        if (event.type !== 'chat' && event.type !== 'end') run.progress(event);
        if (detached !== true && !res.destroyed) res.write(JSON.stringify(event) + '\n');
      };
      try {
        if (detached === true) json(res, 202, { ...receipt, cursor });
        else {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
          push({ type: 'chat', id: chat.id });
        }
        const status = await chat.send(message, delta => push({ type: 'delta', text: delta }), selection, instructions, batch.files, thinking, push);
        receipt.status = status;
        run.finish(status);
        if (detached !== true) push({ type: 'end', status, model: chat.model, thinking: chat.thinking, usage: chat.usage, ...chat.history({})! });
      } catch (error) {
        run.finish('failed', error instanceof ChatError ? error.code : 'SERVER_ERROR');
        if (detached !== true) throw error;
      } finally {
        if (key) {
          activeSends.delete(key);
          if (receipt.status === 'running') receipt.status = 'failed';
          recentSends.set(key, receipt);
          if (recentSends.size > 128) recentSends.delete(recentSends.keys().next().value!);
        }
      }
      if (detached !== true) res.end();
    } finally { releaseLater(chat); }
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
    const hasChat = async (id: string) => events.active.has(id) || (await listChats(workspace)).some(chat => chat.id === id);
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
      if (!chat.busy) chat.close().catch(() => console.error(i18n.server.releaseFailed));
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
