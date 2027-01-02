import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentSession, CacheWarmingMode, SettingsManager } from '@earendil-works/pi-coding-agent';
import { agentRuntime } from './runtime.ts';

const { sdk, agentDir } = await agentRuntime();
const { DEFAULT_THINKING_BUDGETS } = await import('@earendil-works/pi-ai/api/simple-options');
const path = join(agentDir, 'settings.json');
const levels = ['minimal', 'low', 'medium', 'high'] as const;
type Level = typeof levels[number];
const transports = ['auto', 'sse', 'websocket', 'websocket-cached'] as const;
const modes = ['off', 'streaming', 'idle'] as const;
const maxTimer = 2_147_483_647;

export interface AdvancedSettings {
  budgets: Partial<Record<Level, number>>;
  suggested: Record<Level, number>;
  transport: ReturnType<SettingsManager['getTransport']>;
  cacheWarming: CacheWarmingMode;
  httpIdleTimeoutMs: number;
  providerTimeoutMs?: number;
  retryEnabled: boolean;
  maxRetries: number;
  baseDelayMs: number;
}

type Fields = Record<string, unknown>;
function object(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function integer(value: unknown, min: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= maxTimer;
}
function supported<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.some(option => option === value);
}
function requireValid(condition: boolean): asserts condition {
  if (!condition) throw new Error('Invalid Pi settings');
}

// Never return the global settings object: it may contain unrelated private configuration.
function snapshot(raw: Fields): AdvancedSettings {
  const manager = sdk.SettingsManager.inMemory(raw, { projectTrusted: false });
  const { enabled, maxRetries, baseDelayMs } = manager.getRetrySettings();
  const transport = manager.getTransport();
  const httpIdleTimeoutMs = manager.getHttpIdleTimeoutMs();
  const providerTimeoutMs = manager.getProviderRetrySettings().timeoutMs;
  requireValid(typeof enabled === 'boolean' && integer(maxRetries, 0) && integer(baseDelayMs, 0)
    && supported(transports, transport) && integer(httpIdleTimeoutMs, 0)
    && (providerTimeoutMs === undefined || integer(providerTimeoutMs, 0))
    && (raw.cacheWarming === undefined || supported(modes, raw.cacheWarming)));
  const budgets: AdvancedSettings['budgets'] = {};
  for (const level of levels) {
    const value = manager.getThinkingBudgets()?.[level];
    if (value !== undefined) { requireValid(integer(value, 1)); budgets[level] = value; }
  }
  return { budgets, suggested: { ...DEFAULT_THINKING_BUDGETS } as AdvancedSettings['suggested'], transport,
    cacheWarming: manager.getCacheWarmingMode(), httpIdleTimeoutMs, providerTimeoutMs,
    retryEnabled: enabled, maxRetries, baseDelayMs };
}

function read(): Fields {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return {};
  requireValid(info.isFile() && info.nlink === 1);
  const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)));
  requireValid(object(raw) && (raw.retry === undefined || object(raw.retry))
    && (raw.thinkingBudgets === undefined || object(raw.thinkingBudgets)));
  return raw;
}

function patch(raw: Fields, key: string, value: unknown) {
  const retry = object(raw.retry) ? raw.retry : {};
  const budgets = object(raw.thinkingBudgets) ? raw.thinkingBudgets : {};
  switch (key) {
    case 'reset':
      if (value !== true) return false;
      for (const name of ['transport', 'websockets', 'cacheWarming', 'httpIdleTimeoutMs']) delete raw[name];
      for (const name of ['enabled', 'maxRetries', 'baseDelayMs']) delete retry[name];
      if (!Object.keys(retry).length) delete raw.retry;
      for (const level of levels) delete budgets[level];
      if (!Object.keys(budgets).length) delete raw.thinkingBudgets;
      break;
    case 'customBudgets':
      if (typeof value !== 'boolean') return false;
      if (value) {
        for (const level of levels) budgets[level] ??= DEFAULT_THINKING_BUDGETS[level];
      } else {
        for (const level of levels) delete budgets[level];
      }
      if (Object.keys(budgets).length) raw.thinkingBudgets = budgets;
      else delete raw.thinkingBudgets;
      break;
    case 'transport':
      if (!supported(transports, value)) return false;
      delete raw.websockets;
      raw.transport = value;
      break;
    case 'cacheWarming':
      if (!supported(modes, value)) return false;
      raw.cacheWarming = value;
      break;
    case 'httpIdleTimeoutMs':
      if (!integer(value, 0)) return false;
      raw.httpIdleTimeoutMs = value;
      break;
    case 'retryEnabled': case 'maxRetries': case 'baseDelayMs':
      if (key === 'retryEnabled' ? typeof value !== 'boolean' : !integer(value, 0)) return false;
      retry[key === 'retryEnabled' ? 'enabled' : key] = value;
      raw.retry = retry;
      break;
    default:
      if (!supported(levels, key) || !integer(value, 1) || !levels.some(level => budgets[level] !== undefined)) return false;
      budgets[key] = value;
  }
  return true;
}

// SettingsManager lacks setters for budget and retry numbers. Use Pi's own lock directory
// convention (proper-lockfile, realpath:false) and replace just one validated patch atomically.
function locked<T>(work: () => T): T {
  const lock = path + '.lock';
  mkdirSync(lock, { mode: 0o700 });
  try { return work(); }
  finally { rmdirSync(lock); }
}
export function readAdvanced() {
  return locked(() => snapshot(read()));
}
let latest: AdvancedSettings | undefined;
const listeners = new Set<(mode: CacheWarmingMode) => void>();
export function writeAdvanced(change: unknown) {
  if (!object(change) || Object.keys(change).length !== 2 || typeof change.key !== 'string' || !Object.hasOwn(change, 'value')) return null;
  const { key, value } = change;
  const next = locked(() => {
    const raw = read();
    if (!patch(raw, key, value)) return null;
    const result = snapshot(raw);
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, JSON.stringify(raw, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
      renameSync(temp, path);
    } finally { rmSync(temp, { force: true }); }
    return result;
  });
  if (next) {
    latest = next;
    for (const apply of listeners) apply(next.cacheWarming);
  }
  return next;
}

// Each live Agent owns a snapshot. Re-read at a task boundary, not halfway through a turn.
export function runtimeSettings(manager: SettingsManager) {
  let applied = latest;
  const readMode = manager.getCacheWarmingMode.bind(manager);
  // Pi reads warming from global settings, ignoring applyOverrides. Expose a pending
  // change to the timer until this session can safely reload the full file.
  let pendingMode: CacheWarmingMode | undefined;
  manager.getCacheWarmingMode = () => pendingMode ?? readMode();
  return (session: AgentSession) => {
    function cache(next: CacheWarmingMode) {
      if (next === manager.getCacheWarmingMode()) return;
      // The public session method reconciles timers but also writes settings. Suppress
      // just that synchronous duplicate write; otherwise reset would recreate the key.
      const persist = manager.setCacheWarmingMode;
      manager.setCacheWarmingMode = mode => { pendingMode = mode; };
      try { session.setCacheWarmingMode(next); }
      finally { manager.setCacheWarmingMode = persist; }
    }
    if (latest && applied !== latest) cache(latest.cacheWarming);
    listeners.add(cache);
    return {
      async sync() {
        while (applied !== latest) {
          const target = latest;
          await manager.reload();
          manager.applyOverrides({ images: { autoResize: false } });
          const error = manager.drainErrors()[0];
          if (error) throw error.error;
          if (target === latest) pendingMode = undefined;
          session.agent.transport = manager.getTransport();
          session.agent.thinkingBudgets = manager.getThinkingBudgets();
          applied = target;
        }
      },
      dispose() { listeners.delete(cache); },
    };
  };
}
