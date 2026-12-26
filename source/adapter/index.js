import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ModelRuntime, SettingsManager } from '@earendil-works/pi-coding-agent';
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai';

/** @import { Providers, Provider } from './index.js' */

const root = resolve(import.meta.dirname, '../..');
const protocols = {
  chat: 'openai-completions', responses: 'openai-responses',
  messages: 'anthropic-messages', gemini: 'google-generative-ai',
};

export class ProviderError extends Error {}

// The SDK uses different spellings for the same method across providers.
function loginMethod(id) {
  switch (id) {
    case 'browser': return 'browser';
    case 'device-code': case 'device_code': return 'deviceCode';
    case 'copy_code': return 'copyCode';
    default: throw new ProviderError('invalid');
  }
}

function localFile(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new ProviderError('storage');
  return Boolean(stat);
}

function save(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

function describeModel(m, definition) {
  return {
    id: m.id, name: m.name, type: m.type ?? 'chat', input: m.input, output: m.output,
    context: m.contextWindow, maxOutput: m.maxTokens, manual: Boolean(definition),
    // Keep optional fields empty when the SDK supplied a default.
    ...(definition && { settings: {
      displayName: definition.name, contextWindow: definition.contextWindow, maxTokens: definition.maxTokens,
      images: definition.input?.includes('image') ?? false, reasoning: definition.reasoning ?? false,
    } }),
    thinking: (m.type ?? 'chat') === 'chat' ? getSupportedThinkingLevels(m) : [],
  };
}

/** @returns {Promise<Providers>} */
export async function openProviders(dir = join(root, 'agent'), { network = true } = {}) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!lstatSync(dir).isDirectory()) throw new ProviderError('storage');
  const authPath = join(dir, 'auth.json');
  const modelsPath = join(dir, 'models.json');
  localFile(authPath);
  localFile(join(dir, 'settings.json'));
  localFile(join(dir, 'models-store.json'));
  let config = localFile(modelsPath) ? JSON.parse(readFileSync(modelsPath, 'utf8')) : { providers: {} };
  config.providers ??= {};
  const runtime = await ModelRuntime.create({ authPath, modelsPath, allowModelNetwork: false });
  if (runtime.getError()) throw new ProviderError('storage');

  const protocolNames = /** @type {(keyof typeof protocols)[]} */ (Object.keys(protocols));

  function provider(id) {
    const p = runtime.getProvider(id);
    if (!p) throw new ProviderError('unknown');
    return p;
  }

  function canAddModel(id) {
    const entry = config.providers[id];
    const chat = runtime.getModels(id);
    // Match Pi's defaults for a new chat model with no explicit protocol or URL.
    const fallback = (entry?.api && chat.find(m => m.api === entry.api))
      || chat.find(m => m.api === 'openai-completions') || chat[0];
    return Boolean((entry?.api ?? fallback?.api) && (entry?.baseUrl ?? fallback?.baseUrl));
  }

  async function catalog() {
    const credentials = new Map((await runtime.listCredentials()).map(c => [c.providerId, c.type]));
    return Promise.all(runtime.getProviders().map(async p => {
      const entry = config.providers[p.id];
      const custom = p.id.startsWith('sense-') && Boolean(entry);
      const manual = new Map(entry?.models?.map(m => [`${m.type ?? 'chat'}:${m.id}`, m]));
      const auth = credentials.get(p.id);
      // Respect account-specific visibility (e.g. Copilot plans and ChatGPT sign-in).
      const available = auth && (p.filterAllModels || p.filterModels)
        ? await runtime.getAllAvailable(p.id) : runtime.getAllModels(p.id);
      const models = available.map(m => describeModel(m, manual.get(`${m.type ?? 'chat'}:${m.id}`)));
      /** @type {Provider} */
      const item = {
        id: p.id, name: p.name, custom, models, canAddModel: canAddModel(p.id),
        ...(custom && { url: entry.baseUrl, protocol: protocolNames.find(k => protocols[k] === entry.api) }),
        oauth: Boolean(p.auth.oauth?.login), key: Boolean(p.auth.apiKey?.login),
        credentialType: !p.auth.apiKey?.login ? undefined
          : ['amazon-bedrock', 'github-copilot'].includes(p.id) ? 'token' : 'key',
        notice: p.id === 'google-ai-ultra' ? 'googleTerms' : undefined,
        connection: auth === 'oauth' ? 'oauth' : auth ? 'key' : custom && entry.apiKey === 'local' ? 'local' : null,
        fields: { azure: ['resource'], 'cloudflare-workers-ai': ['account'], 'cloudflare-ai-gateway': ['account', 'gateway'] }[p.id] ?? [],
      };
      return item;
    }));
  }

  // Apply the whole definition or restore the previous file and runtime together.
  async function update(change, after) {
    const next = structuredClone(config);
    change(next.providers);
    const existed = localFile(modelsPath);
    save(modelsPath, next);
    try {
      await runtime.refresh({ allowNetwork: false });
      if (runtime.getError()) throw new ProviderError('invalid');
      await after?.();
      config = next;
    } catch (error) {
      if (existed) save(modelsPath, config);
      else rmSync(modelsPath, { force: true });
      await runtime.refresh({ allowNetwork: false });
      throw error;
    }
  }

  async function refresh(id) {
    if (!network || id.startsWith('sense-')) return;
    // A catalog outage must not turn a successfully stored credential into a failed login.
    try {
      await runtime.refresh({ providers: [id], allowNetwork: true, force: true, signal: AbortSignal.timeout(5000) });
    } catch { /* Keep the last known catalog. */ }
  }

  /** @type {Providers['setKey']} */
  async function storeKey(id, { key, account, gateway }) {
    if (!provider(id).auth.apiKey?.login || !key || /^[!$]/.test(key)) throw new ProviderError('invalidKey');
    const answers = [account, gateway];
    await runtime.login(id, 'api_key', {
      notify() {},
      async prompt(prompt) {
        if (prompt.type === 'secret') return key;
        if (prompt.type === 'select') {
          const method = prompt.options.find(o => ['api-key', 'bearer-token'].includes(o.id));
          if (method) return method.id;
        }
        const answer = answers.shift();
        if (prompt.type === 'text' && answer) return answer;
        throw new ProviderError('invalid');
      },
    });
  }

  async function setKey(id, values) {
    provider(id);
    if (id === 'azure') {
      if (!/^[a-z\d-]{1,63}$/i.test(values.resource ?? '')) throw new ProviderError('invalid');
      await update(entries => {
        (entries[id] ??= {}).baseUrl = `https://${values.resource}.openai.azure.com/openai/v1`;
      }, () => storeKey(id, values));
    } else if (id.startsWith('sense-') && config.providers[id]?.apiKey === 'local') {
      await update(entries => { delete entries[id].apiKey; }, () => storeKey(id, values));
    } else await storeKey(id, values);
    await refresh(id);
  }

  /** @type {Providers['oauth']} */
  async function oauth(id, { signal, notify, prompt }) {
    if (!provider(id).auth.oauth?.login) throw new ProviderError('invalid');
    const settings = SettingsManager.create(root, dir, { projectTrusted: false });
    let copyCode = false;
    await runtime.login(id, 'oauth', {
      signal,
      notify(event) {
        if (event.type === 'auth_url') notify({ url: event.url });
        if (event.type === 'device_code') notify({ url: event.verificationUriComplete || event.verificationUri, code: event.userCode });
      },
      async prompt(step) {
        const pending = step.signal ?? signal;
        if (step.type === 'select') {
          const methods = step.options.map(option => loginMethod(option.id));
          const choice = await prompt({ kind: 'method', methods }, pending);
          const selected = step.options[methods.findIndex(method => method === choice)];
          if (!selected) throw new ProviderError('invalid');
          copyCode = choice === 'copyCode';
          return selected.id;
        }
        if (step.type === 'text' && id === 'github-copilot') {
          return prompt({ kind: 'enterpriseDomain', defaultDomain: 'github.com' }, pending);
        }
        if (step.type === 'manual_code') return prompt({ kind: copyCode ? 'copyCode' : 'manual' }, pending);
        throw new ProviderError('invalid');
      },
    }, { agentName: 'Sense', getDeviceId: () => settings.getOrCreateDeviceId() })
      .finally(() => settings.flush());
    await refresh(id);
  }

  function customProvider(id) {
    if (!id.startsWith('sense-') || !config.providers[id]) throw new ProviderError('readonly');
    return config.providers[id];
  }

  function providerFields({ name, protocol, url }, id) {
    if (!Object.hasOwn(protocols, protocol)) throw new ProviderError('invalid');
    if (runtime.getProviders().some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) {
      throw new ProviderError('duplicate');
    }
    return { name, api: protocols[protocol], baseUrl: url };
  }

  /** @type {Providers['addProvider']} */
  async function addProvider({ key, models, ...input }) {
    const fields = providerFields(input);
    const id = `sense-${randomUUID()}`;
    await update(entries => {
      entries[id] = { ...fields, models };
      // Pi requires an auth value even on compatible local servers that ignore it.
      if (!key) entries[id].apiKey = 'local';
    }, key ? () => storeKey(id, { key }) : undefined);
    return id;
  }

  async function editProvider(id, input) {
    const previous = customProvider(id);
    const fields = providerFields(input, id);
    // Disconnect before publishing a different endpoint, even if the process exits mid-edit.
    const moved = previous.baseUrl !== fields.baseUrl;
    if (moved) await runtime.logout(id);
    await update(entries => {
      Object.assign(entries[id], fields);
      if (moved && entries[id].apiKey !== 'local') delete entries[id].apiKey;
    });
  }

  async function addModels(id, models) {
    provider(id);
    if (!canAddModel(id)) throw new ProviderError('modelConfigRequired');
    if (models.some(model => runtime.getModel(id, model.id))) throw new ProviderError('duplicate');
    await update(entries => {
      const entry = entries[id] ??= {};
      (entry.models ??= []).push(...models);
    });
  }

  function manualIndex(id, modelId) {
    provider(id);
    const index = config.providers[id]?.models?.findIndex(m => m.id === modelId && (m.type ?? 'chat') === 'chat');
    if (!(index >= 0)) throw new ProviderError('readonly');
    return index;
  }

  async function editModel(id, originalId, model) {
    const index = manualIndex(id, originalId);
    if (model.id !== originalId && runtime.getModel(id, model.id)) throw new ProviderError('duplicate');
    await update(entries => {
      const previous = entries[id].models[index];
      for (const field of ['name', 'contextWindow', 'maxTokens']) delete previous[field];
      Object.assign(previous, model);
    });
  }

  async function removeModel(id, modelId) {
    const index = manualIndex(id, modelId);
    await update(entries => {
      const entry = entries[id];
      entry.models.splice(index, 1);
      if (!entry.models.length) {
        delete entry.models;
        if (!Object.keys(entry).length) delete entries[id];
      }
    });
  }

  async function removeProvider(id) {
    customProvider(id);
    await update(entries => { delete entries[id]; }, () => runtime.logout(id));
  }

  async function logout(id) {
    provider(id);
    await runtime.logout(id);
  }

  return { catalog, oauth, setKey, logout, addProvider, editProvider, removeProvider, addModels, editModel, removeModel, close: () => runtime.dispose() };
}
