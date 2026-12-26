import { randomUUID } from 'node:crypto';
import { ProviderError } from '../adapter/index.js';
import { openDatabase } from './database.js';

/** @param {unknown} ok @returns {asserts ok} */
function requireValue(ok, code = 'invalid') {
  if (!ok) throw new ProviderError(code);
}

function text(value, max = 256) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1f]/.test(value));
  return value.trim();
}

function key(value) {
  const literal = text(value, 8192);
  requireValue(!/^[!$]|\$\{|\s/.test(literal), 'invalidKey');
  return literal;
}

function model(input) {
  const id = text(input.modelId);
  requireValue(!/\s/.test(id));
  /** @type {import('../adapter/index.js').ModelInput} */
  const result = { id, input: input.images === true ? ['text', 'image'] : ['text'], reasoning: input.reasoning === true };
  if (input.displayName) result.name = text(input.displayName);
  for (const field of ['contextWindow', 'maxTokens']) {
    if (input[field] == null) continue;
    requireValue(Number.isSafeInteger(input[field]) && input[field] > 0);
    result[field] = input[field];
  }
  return result;
}

function models(input) {
  const items = input.models === undefined ? [input] : input.models;
  requireValue(Array.isArray(items) && items.length > 0);
  const result = items.map(item => {
    requireValue(item && typeof item === 'object' && !Array.isArray(item));
    return model(item);
  });
  requireValue(new Set(result.map(m => m.id)).size === result.length, 'duplicate');
  return result;
}

/** @returns {import('../adapter/index.js').ProviderFields} */
function custom(input) {
  const url = URL.parse(text(input.url, 2048));
  requireValue(url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash, 'invalidUrl');
  const protocol = text(input.protocol);
  requireValue(protocol === 'chat' || protocol === 'responses' || protocol === 'messages' || protocol === 'gemini');
  return { name: text(input.name, 80), url: url.href.replace(/\/$/, ''), protocol };
}

/** @param {import('../adapter/index.js').AuthorizationPrompt} question */
function loginAnswer(question, value) {
  if (question.kind === 'method') {
    requireValue(question.methods.includes(value));
    return value;
  }
  if (question.kind === 'enterpriseDomain') {
    requireValue(typeof value === 'string');
    const domain = value.trim().replace(/^https:\/\//i, '').replace(/\/$/, '');
    if (!value.trim()) return '';
    requireValue(domain.length <= 253 && /^[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}$/i.test(domain)
      && domain.split('.').every(label => label.length <= 63 && !label.startsWith('-') && !label.endsWith('-')), 'invalidDomain');
    return domain.toLowerCase();
  }
  return text(value, 8192);
}

// One local user, one interactive login. Keep callbacks, tokens and prompts off URLs.
/** @param {import('../adapter/index.js').Providers} adapter */
function beginLogin(adapter, id) {
  const controller = new AbortController();
  const { signal } = controller;
  const state = { ticket: randomUUID(), status: 'waiting' };
  let answer;
  const timeout = setTimeout(() => controller.abort(), 10 * 60_000).unref();
  const done = adapter.oauth(id, {
    signal,
    notify({ url, code }) {
      const target = URL.parse(url);
      if (target?.protocol !== 'https:') return;
      state.url = target.href;
      state.code = code;
    },
    prompt(question, stepSignal) {
      const pending = AbortSignal.any([stepSignal, signal]);
      pending.throwIfAborted();
      state.prompt = question;
      return new Promise((resolve, reject) => {
        const clear = () => { answer = undefined; delete state.prompt; };
        const cancel = () => { clear(); reject(pending.reason); };
        pending.addEventListener('abort', cancel, { once: true });
        answer = (kind, value) => {
          requireValue(kind === question.kind, 'expired');
          const result = loginAnswer(question, value);
          pending.removeEventListener('abort', cancel);
          clear();
          resolve(result);
        };
      });
    },
  }).then(() => { state.status = 'done'; }, () => { state.status = signal.aborted ? 'expired' : 'failed'; })
    .finally(() => {
      clearTimeout(timeout);
      delete state.url;
      delete state.code;
      delete state.prompt;
      answer = undefined;
    });
  return {
    state,
    respond(kind, value) { requireValue(answer, 'expired'); answer(kind, value); },
    async cancel() { controller.abort(); await done; },
  };
}

/** @param {import('../adapter/index.js').Providers} adapter */
export function providerService(adapter, dataDir) {
  const db = openDatabase(dataDir);
  const list = db.prepare('SELECT provider, type, model_id FROM enabled_models');
  const enable = db.prepare('INSERT OR IGNORE INTO enabled_models (provider, type, model_id) VALUES (?, ?, ?)');
  const disable = db.prepare('DELETE FROM enabled_models WHERE provider = ? AND type = ? AND model_id = ?');
  const modelKey = (provider, type, modelId) => JSON.stringify([provider, type, modelId]);

  async function catalog() {
    const providers = await adapter.catalog();
    const enabled = new Set(list.all().map(row => modelKey(row.provider, row.type, row.model_id)));
    return providers.map(p => ({ ...p, models: p.models.map(m => ({
      ...m, enabled: enabled.has(modelKey(p.id, m.type, m.id)),
    })) }));
  }

  let login;
  let writing = false;

  async function request(action, input) {
    requireValue(input && typeof input === 'object' && !Array.isArray(input));
    if (action === 'catalog') return catalog();
    if (['oauth/status', 'oauth/answer', 'oauth/cancel'].includes(action)) {
      requireValue(login && input.ticket === login.state.ticket, 'expired');
      if (action === 'oauth/answer') login.respond(input.kind, input.value);
      if (action === 'oauth/cancel') await login.cancel();
      return login.state;
    }
    requireValue(!writing && login?.state.status !== 'waiting', 'busy');
    writing = true;
    try {
      if (action === 'providers/add') {
        return { id: await adapter.addProvider({
          ...custom(input), key: input.key ? key(input.key) : undefined, models: models(input),
        }) };
      }
      const id = text(input.provider);
      switch (action) {
        case 'oauth/start':
          login = beginLogin(adapter, id);
          return login.state;
        case 'key': {
          const fields = { key: key(input.key) };
          for (const field of ['account', 'gateway', 'resource']) {
            if (input[field] != null) fields[field] = text(input[field]);
          }
          await adapter.setKey(id, fields);
          break;
        }
        case 'logout': await adapter.logout(id); break;
        case 'providers/edit': await adapter.editProvider(id, custom(input)); break;
        case 'providers/remove':
          await adapter.removeProvider(id);
          db.prepare('DELETE FROM enabled_models WHERE provider = ?').run(id);
          break;
        case 'models/enable': {
          const { type, enabled } = input;
          const modelId = text(input.modelId);
          requireValue(typeof enabled === 'boolean' && ['chat', 'image', 'classifier'].includes(type));
          const provider = (await adapter.catalog()).find(p => p.id === id);
          requireValue(provider?.models.some(m => m.type === type && m.id === modelId), 'unknown');
          (enabled ? enable : disable).run(id, type, modelId);
          break;
        }
        case 'models/add': await adapter.addModels(id, models(input)); break;
        case 'models/edit': {
          const previous = text(input.originalId);
          const next = model(input);
          await adapter.editModel(id, previous, next);
          if (previous !== next.id) {
            db.prepare("UPDATE enabled_models SET model_id = ? WHERE provider = ? AND type = 'chat' AND model_id = ?")
              .run(next.id, id, previous);
          }
          break;
        }
        case 'models/remove': {
          const modelId = text(input.modelId);
          await adapter.removeModel(id, modelId);
          disable.run(id, 'chat', modelId);
          break;
        }
        default: throw new ProviderError('unknown');
      }
      return { id };
    } finally {
      writing = false;
    }
  }
  return { request, async close() {
    try { await login?.cancel(); await adapter.close(); }
    finally { db.close(); }
  } };
}
