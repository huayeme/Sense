import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';

const protocols = new Set([
  'openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai',
  'mistral-conversations', 'azure-openai-responses', 'bedrock-converse-stream', 'google-vertex',
]);
const prices = ['input', 'output', 'cacheRead', 'cacheWrite'] as const;
export type ModelPrices = Partial<Record<typeof prices[number], number>>;
const providerId = /^sense-[0-9a-f-]{36}$/;

type Fields = Record<string, unknown>;
type ModelDefinition = Fields & { id: string };
type Config = Fields & { providers: Record<string, unknown>; senseEnabledModels?: unknown };
type CatalogModel = { id: string; api: string; baseUrl: string };
type CatalogProvider = { id: string; name: string; models: readonly CatalogModel[] };
export class InvalidProviderConfig extends Error {}

function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new InvalidProviderConfig();
}

function record(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, limit = 256) {
  requireValue(typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value));
  return value.trim();
}

function literal(value: unknown) {
  const secret = text(value, 8192);
  requireValue(!secret.startsWith('!'));
  // Pi interprets dollar references in models.json; these inputs are literal values.
  return secret.replaceAll('$', () => '$$');
}

function parseModels(value: unknown): ModelDefinition[] {
  requireValue(Array.isArray(value) && value.length > 0 && value.length <= 100);
  const models = value.map(item => {
    requireValue(record(item));
    const id = text(item.id);
    const name = text(item.name ?? '');
    const { contextWindow, maxTokens, image, thinking, cost: draftCost } = item;
    requireValue(id && !/\s/.test(id));
    requireValue(typeof contextWindow === 'number' && Number.isSafeInteger(contextWindow) && contextWindow > 0);
    requireValue(typeof maxTokens === 'number' && Number.isSafeInteger(maxTokens) && maxTokens > 0);
    requireValue(typeof image === 'boolean' && typeof thinking === 'boolean');
    requireValue(draftCost === undefined || record(draftCost));
    // Pi requires all four rates when cost is present. Keep its fallback zeros out of the catalog.
    const missing = prices.filter(key => draftCost?.[key] == null);
    const cost = missing.length === prices.length ? undefined : Object.fromEntries(prices.map(key => {
      const rate = draftCost?.[key] ?? 0;
      requireValue(typeof rate === 'number' && Number.isFinite(rate) && rate >= 0);
      return [key, rate];
    }));
    return { id, name: name || id, contextWindow, maxTokens,
      reasoning: thinking, input: image ? ['text', 'image'] : ['text'], cost,
      senseMissingPrices: cost && missing.length ? missing : undefined };
  });
  requireValue(new Set(models.map(model => model.id)).size === models.length);
  return models;
}

function parseHeaders(value: unknown) {
  requireValue(Array.isArray(value) && value.length <= 32);
  const headers = new Map<string, [string, string]>();
  for (const row of value) {
    requireValue(record(row));
    const name = text(row.key, 128);
    requireValue(/^[!#$%&'*+.^_`|~\dA-Za-z-]+$/.test(name));
    const normalized = name.toLowerCase();
    const value = literal(row.value);
    requireValue(value && !headers.has(normalized));
    headers.set(normalized, [name, value]);
  }
  return Object.fromEntries(headers.values());
}

function endpoint(value: unknown) {
  const input = text(value, 2048);
  const url = URL.canParse(input) ? new URL(input) : undefined;
  requireValue(url && ['http:', 'https:'].includes(url.protocol) &&
    !url.username && !url.password && !url.hash && !url.search);
  return url.href;
}

function managed(config: Config, id: string) {
  const provider = config.providers[id];
  return providerId.test(id) && record(provider) && provider.senseManaged === true ? provider : undefined;
}

export function describeManagedProvider(config: Config, id: string) {
  const provider = managed(config, id);
  if (!provider || typeof provider.api !== 'string' || typeof provider.baseUrl !== 'string') return;
  return {
    custom: true, protocol: provider.api, baseUrl: provider.baseUrl,
    hasKey: typeof provider.apiKey === 'string' && provider.senseLocal !== true,
    local: provider.senseLocal === true,
    headerNames: record(provider.headers) ? Object.keys(provider.headers) : [],
  };
}

function definitions(config: Config, id: string) {
  const provider = config.providers[id];
  return record(provider) && Array.isArray(provider.models) ? provider.models.filter(record) : [];
}

export function describeModel(config: Config, provider: string, id: string, rates: ModelPrices) {
  const definition = definitions(config, provider).find(item => item.id === id && (!item.type || item.type === 'chat'));
  const manual = !!managed(config, provider) || definition?.senseManaged === true;
  if (manual && !definition?.cost) return { manual, cost: undefined };
  const missing = definition?.senseMissingPrices;
  const cost: ModelPrices = {};
  for (const key of prices) {
    if (manual && Array.isArray(missing) && missing.includes(key)) continue;
    if (rates[key] != null) cost[key] = rates[key];
  }
  return { manual, cost };
}

export function modelDefaults(config: Config, provider: string, models: readonly CatalogModel[]) {
  const entry = config.providers[provider];
  const api = record(entry) && typeof entry.api === 'string' ? entry.api : undefined;
  const baseUrl = record(entry) && typeof entry.baseUrl === 'string' ? entry.baseUrl : undefined;
  const fallback = (api && models.find(model => model.api === api)) ||
    models.find(model => model.api === 'openai-completions') || models[0];
  const protocol = api ?? fallback?.api;
  const url = baseUrl ?? fallback?.baseUrl;
  return protocol && url ? { api: protocol, baseUrl: url } : undefined;
}

const selectionKey = (provider: string, id: string) => JSON.stringify([provider, id]);

export function enabledModels(config: Config) {
  const enabled = Array.isArray(config.senseEnabledModels) ? config.senseEnabledModels : [];
  return new Map(enabled
    .filter((entry): entry is [string, string] => Array.isArray(entry) && entry.length === 2 && entry.every(field => typeof field === 'string'))
    .map(([provider, id]) => [selectionKey(provider, id), [provider, id] as const]));
}

export function modelSelected(enabled: ReturnType<typeof enabledModels>, provider: string, id: string) {
  return enabled.has(selectionKey(provider, id));
}

export async function readProviderConfig(path: string, writing = false): Promise<Config> {
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!info) return { providers: {} };
  if (!info.isFile() || info.nlink !== 1) throw new Error('Invalid provider configuration file');
  const source = await readFile(path, 'utf8');
  let config: unknown;
  try { config = JSON.parse(source.replace(/^\uFEFF/, '')); }
  catch (error) {
    // Pi can read JSON with comments. Leave such user-authored files intact.
    if (!writing && error instanceof SyntaxError) return { providers: {} };
    throw error;
  }
  if (!record(config) || !record(config.providers)) {
    if (!writing) return { providers: {} };
    throw new Error('Invalid provider configuration');
  }
  return { ...config, providers: config.providers };
}

export async function writeProviderConfig(path: string, config: Config) {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    await rename(temp, path);
  } finally { await rm(temp, { force: true }); }
}

export function updateProviderConfig(config: Config, input: Fields, catalog: readonly CatalogProvider[]) {
  const provider = input.provider === undefined ? '' : text(input.provider);
  const entry = managed(config, provider);
  const enabled = enabledModels(config);
  const existing = catalog.find(item => item.id === provider);
  switch (input.op) {
    case 'save': {
      const name = text(input.name);
      const api = text(input.protocol);
      const baseUrl = endpoint(input.baseUrl);
      requireValue(name && protocols.has(api) && (!provider || entry));
      requireValue(!catalog.some(item => item.id !== provider && item.name.toLowerCase() === name.toLowerCase()));
      const moved = !!entry && (entry.baseUrl !== baseUrl || entry.api !== api);
      const headers = input.headers === undefined && !moved ? entry?.headers : input.headers === undefined ? undefined : parseHeaders(input.headers);
      let apiKey = moved ? undefined : entry?.apiKey;
      let senseLocal = !moved && entry?.senseLocal === true;
      requireValue(input.local === undefined || (input.local === true && input.key === undefined));
      if (input.key !== undefined) {
        apiKey = literal(input.key) || undefined;
        senseLocal = false;
      }
      if (input.local === true || (!entry && !apiKey)) {
        // Pi needs an authentication value for local OpenAI-compatible servers.
        apiKey = 'local';
        senseLocal = true;
      }
      const models = input.models === undefined && entry ? entry.models : parseModels(input.models);
      config.providers[provider || `sense-${randomUUID()}`] = {
        senseManaged: true, name, api, baseUrl, models, apiKey, senseLocal, headers,
      };
      break;
    }
    case 'connection': {
      // A credential action must never resubmit a stale endpoint, headers or model list.
      requireValue(entry);
      if (input.action === 'enableLocal') {
        requireValue(!entry.apiKey && !entry.senseLocal);
        entry.apiKey = 'local';
        entry.senseLocal = true;
      } else {
        requireValue(typeof entry.apiKey === 'string' && input.action === (entry.senseLocal ? 'disableLocal' : 'removeKey'));
        delete entry.apiKey;
        entry.senseLocal = false;
      }
      break;
    }
    case 'remove':
      requireValue(entry);
      delete config.providers[provider];
      for (const [key, [owner]] of enabled) if (owner === provider) enabled.delete(key);
      break;
    case 'enable': {
      const id = text(input.modelId);
      requireValue(existing?.models.some(model => model.id === id) && typeof input.enabled === 'boolean');
      const key = selectionKey(provider, id);
      if (input.enabled) enabled.set(key, [provider, id]);
      else enabled.delete(key);
      break;
    }
    case 'models':
    case 'removeModel': {
      requireValue(existing);
      const raw = config.providers[provider];
      const configured = record(raw) ? raw : {};
      const models = definitions(config, provider);
      const editable = (item: Fields, id: string) => item.id === id &&
        (!item.type || item.type === 'chat') && (!!entry || item.senseManaged === true);
      config.providers[provider] = configured;
      if (input.op === 'removeModel') {
        const id = text(input.modelId);
        requireValue(models.some(item => editable(item, id)));
        const remaining = models.filter(item => !editable(item, id));
        if (remaining.length || entry) configured.models = remaining;
        else {
          delete configured.models;
          if (!Object.keys(configured).length) delete config.providers[provider];
        }
        enabled.delete(selectionKey(provider, id));
        break;
      }
      const submitted = parseModels(input.models);
      if (input.previousId === undefined) {
        const defaults = modelDefaults(config, provider, existing.models);
        requireValue(entry || defaults);
        requireValue(!submitted.some(model => existing.models.some(item => item.id === model.id) ||
          models.some(item => item.id === model.id && (!item.type || item.type === 'chat'))));
        configured.models = [...models, ...submitted.map(model =>
          entry ? model : { ...defaults, ...model, senseManaged: true })];
        break;
      }
      const previous = text(input.previousId);
      const next = submitted[0];
      requireValue(submitted.length === 1 && models.some(item => editable(item, previous)));
      requireValue(previous === next.id || (!existing.models.some(item => item.id === next.id) &&
        !models.some(item => item.id === next.id && (!item.type || item.type === 'chat'))));
      configured.models = models.map(item => editable(item, previous) ? { ...item, ...next } : item);
      if (enabled.delete(selectionKey(provider, previous))) enabled.set(selectionKey(provider, next.id), [provider, next.id]);
      break;
    }
    default: throw new InvalidProviderConfig();
  }
  config.senseEnabledModels = [...enabled.values()];
}
