import { i18n } from './i18n.ts';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import * as engine from './pi.ts';
import { InvalidProviderConfig } from './provider-config.ts';
import type { SkillCatalog, SkillDetail } from './skill-catalog.ts';
import { SkillError } from './skill-sources.ts';
import * as skills from './skill-runtime.ts';
import { setSkillEnabled as changeSkill } from './skill-config.ts';

export type { SkillCatalog, SkillDetail, SkillInfo } from './skill-catalog.ts';

export interface ChatSummary {
  id: string;
  title: string;
  busy?: boolean;
  updatedAt: number;
}

export interface Attachment { token: string; name: string; type: string; size: number }
export type ThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type Thinking = ThinkingLevel | 'auto';
type Tool = { id: string; name: string; args: Record<string, unknown>; status: 'running' | 'done' | 'failed' | 'stopped' };
export type Activity = { type: 'thinking'; text: string } | ({ type: 'tool'; text: string } & Tool)
  | ({ type: 'result'; text: string } & Pick<Tool, 'id' | 'status'>);
export type ChatMessage = {
  attachments?: Attachment[];
  text: string;
  timestamp: number;
} & ({ role: 'user' | 'assistant' | 'thinking' } | ({ role: 'tool' } & Tool));

export type ChatInstructions = { system?: string; project?: string; session?: string };

export interface HistoryPage {
  messages: ChatMessage[];
  paging: { ids: string[]; before: string | null; after: string | null };
}
export type HistoryQuery = { limit?: number; before?: string; after?: string; around?: string };

export interface Chat {
  readonly id: string;
  readonly busy: boolean;
  readonly thinking: Thinking;
  skills(): Promise<SkillCatalog>;
  skill(id: string): Promise<SkillDetail>;
  refreshSkills(): Promise<SkillCatalog>;
  rename(title: string): Promise<void>;
  branch(turn: string, title: string): Promise<Chat>;
  readonly model: ModelRef | null;
  history(): ChatMessage[];
  history(query: HistoryQuery): HistoryPage | null;
  send(text: string, onDelta?: (text: string) => void, model?: ModelRef | null, instructions?: ChatInstructions, files?: (Attachment & { path: string })[], level?: Thinking, onActivity?: (event: Activity) => void, onAccepted?: (publish: () => void) => void): Promise<'done' | 'stopped' | 'truncated'>;
  stop(): Promise<void>;
  close(): Promise<void>;
}

export type ChatErrorCode = 'INVALID_WORKSPACE' | 'INVALID_INPUT' | 'NOT_FOUND'
  | 'NO_MODEL' | 'MODEL_UNAVAILABLE' | 'PROVIDER_AUTH'
  | 'SKILL_UNAVAILABLE' | 'SKILL_CHANGED' | 'SKILL_SETTINGS' | 'SKILL_CONFLICT' | 'SKILL_INTERRUPTED'
  | 'CLOSED' | 'BUSY' | 'SEND_FAILED' | 'ENGINE_FAILED';

export type ChatOperation = 'create' | 'open' | 'list' | 'history' | 'send' | 'stop' | 'close' | 'model' | 'catalog' | 'provider' | 'defaultModel' | 'skills';

export interface ModelRef { provider: string; id: string }
export interface Catalog {
  readOnly: boolean;
  defaultModel: ModelRef | null;
  providers: Array<{
    id: string; name: string; supports: ('oauth' | 'apikey')[];
    connected: boolean; authMode?: 'oauth' | 'apikey'; removable: boolean;
    connection?: 'oauth' | 'apikey' | 'local';
    custom?: boolean; protocol?: string; baseUrl?: string; hasKey?: boolean; headerNames?: string[]; canAddModels?: boolean;
    models: Array<{
      id: string; name: string; contextWindow: number; maxTokens: number;
      thinking: boolean; levels: ThinkingLevel[]; image: boolean; enabled: boolean;
      selected?: boolean; manual?: boolean; cost?: { input: number; output: number; cacheRead: number; cacheWrite: number };
    }>;
  }>;
}

export interface LoginPrompt {
  label: string; hint?: string; secret: boolean;
  choices?: { id: string; label: string; description?: string }[];
}
export interface LoginInteraction {
  signal?: AbortSignal;
  ask(step: LoginPrompt, signal: AbortSignal): Promise<string>;
  show(notice: {text?: string; url?: string; code?: string}): void;
}

const vendor = new URL('../../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
export const markdownScripts = {
  marked: new URL('marked.min.js', vendor),
  cjk: new URL('marked-cjk-friendly.min.js', vendor),
  highlight: new URL('highlight.min.js', vendor),
};

export class ChatError extends Error {
  readonly code: ChatErrorCode;
  readonly operation: ChatOperation;
  constructor(code: ChatErrorCode, operation: ChatOperation, cause?: unknown) {
    super(code, { cause });
    this.code = code;
    this.operation = operation;
  }
}

async function invoke<T>(operation: ChatOperation, action: () => Promise<T> | T): Promise<T> {
  try { return await action(); }
  catch (error) {
    if (error instanceof ChatError) throw error;
    if (error instanceof SkillError) throw new ChatError(error.code, operation);
    if (error instanceof engine.InvalidThinkingLevel) throw new ChatError('INVALID_INPUT', operation);
    if (error instanceof engine.ProviderAuthError) throw new ChatError('PROVIDER_AUTH', operation);
    if (error instanceof engine.ModelUnavailable) throw new ChatError('MODEL_UNAVAILABLE', operation);
    if (error instanceof InvalidProviderConfig) throw new ChatError('INVALID_INPUT', operation);
    throw new ChatError(operation === 'send' ? 'SEND_FAILED' : 'ENGINE_FAILED', operation, error);
  }
}

async function directory(path: string, operation: ChatOperation) {
  if (typeof path === 'string' && isAbsolute(path)) {
    const cwd = await realpath(path).catch(() => null);
    if (cwd && await stat(cwd).then(s => s.isDirectory(), () => false)) return cwd;
  }
  throw new ChatError('INVALID_WORKSPACE', operation);
}

export async function listChats(path: string): Promise<ChatSummary[]> {
  const cwd = await directory(path, 'list');
  return invoke('list', () => engine.list(cwd));
}

export async function searchSources(path: string) {
  const cwd = await directory(path, 'history');
  return invoke('history', () => engine.searchSources(cwd));
}

const live = new Map<string, Promise<Chat>>();
const keyOf = (cwd: string, id: string) => JSON.stringify([cwd, id]);

export async function createChat(path: string, reservedId?: string): Promise<Chat> {
  const cwd = await directory(path, 'create');
  const instance = await invoke('create', () => engine.create(cwd, reservedId));
  const key = keyOf(cwd, instance.id);
  const chat = handle(instance, key, cwd);
  live.set(key, Promise.resolve(chat));
  return chat;
}

export async function openChat(path: string, id: string): Promise<Chat> {
  const cwd = await directory(path, 'open');
  if (typeof id !== 'string' || !id) throw new ChatError('NOT_FOUND', 'open');
  const key = keyOf(cwd, id);
  if (!live.has(key)) {
    const pending = invoke('open', () => engine.open(cwd, id)).then(instance => {
      if (!instance) throw new ChatError('NOT_FOUND', 'open');
      return handle(instance, key, cwd);
    }).catch((err: unknown) => { live.delete(key); throw err; });
    live.set(key, pending);
  }
  return live.get(key)!;
}

function handle(instance: Awaited<ReturnType<typeof engine.create>>, key: string, cwd: string): Chat {
  let closed = false;
  function check(operation: ChatOperation) {
    if (closed) throw new ChatError('CLOSED', operation);
  }
  function history(): ChatMessage[];
  function history(options: HistoryQuery): HistoryPage | null;
  function history(options?: HistoryQuery) {
    check('history');
    try { return instance.history(options); }
    catch { throw new ChatError('ENGINE_FAILED', 'history'); }
  }
  return Object.freeze<Chat>({
    id: instance.id,
    get model() { check('model'); return instance.model; },
    get thinking() { check('history'); return instance.thinking; },
    get busy() { return !closed && instance.busy; },
    history,
    async skills() {
      check('skills');
      return invoke('skills', () => instance.skills());
    },
    async skill(id) {
      check('skills');
      if (!validSkillKey(id)) throw new ChatError('INVALID_INPUT', 'skills');
      return invoke('skills', () => instance.skill(id));
    },
    async refreshSkills() {
      check('skills');
      if (instance.busy) throw new ChatError('BUSY', 'skills');
      return invoke('skills', () => instance.skills(true));
    },
    async branch(turn, title) {
      check('create');
      if (instance.busy) throw new ChatError('BUSY', 'create');
      const fork = await invoke('create', () => instance.branch(turn, title));
      if (!fork) throw new ChatError('NOT_FOUND', 'create');
      const forkKey = keyOf(cwd, fork.id);
      const chat = handle(fork, forkKey, cwd);
      live.set(forkKey, Promise.resolve(chat));
      return chat;
    },
    async rename(title) {
      check('history');
      if (instance.busy) throw new ChatError('BUSY', 'history');
      if (typeof title !== 'string' || !title.trim() || title.length > 128 || !title.isWellFormed() || /[\x00-\x1f\x7f]/.test(title)) {
        throw new ChatError('INVALID_INPUT', 'history');
      }
      await invoke('history', () => instance.rename(title.trim()));
    },
    async send(text, onDelta = () => {}, model = null, instructions = {}, files = [], level, onActivity = () => {}, onAccepted) {
      check('send');
      if (instance.busy) throw new ChatError('BUSY', 'send');
      if (!instructions || typeof instructions !== 'object' || Array.isArray(instructions) ||
          Object.entries(instructions).some(([name, value]) => !['system', 'project', 'session'].includes(name) || typeof value !== 'string')) {
        throw new ChatError('INVALID_INPUT', 'send');
      }
      if ((onAccepted !== undefined && typeof onAccepted !== 'function') || typeof onActivity !== 'function' || (level !== undefined && !validThinking(level))) throw new ChatError('INVALID_INPUT', 'send');
      if (!Array.isArray(files) || files.some(file => !file || typeof file.path !== 'string' || !isAbsolute(file.path))) {
        throw new ChatError('INVALID_INPUT', 'send');
      }
      if (typeof text !== 'string' || (!text.trim() && !files.length) || typeof onDelta !== 'function' || (model !== null && !validModel(model))) {
        throw new ChatError('INVALID_INPUT', 'send');
      }
      return invoke('send', () => instance.send(text, delta => {
        try { onDelta(delta); } catch { onDelta = () => {}; }
      }, model, instructions, files, level, event => {
        try { onActivity(event); } catch { onActivity = () => {}; }
      }, onAccepted));
    },
    async stop() {
      check('stop');
      if (instance.busy) await invoke('stop', () => instance.stop());
    },
    async close() {
      if (closed) return;
      if (instance.busy) throw new ChatError('BUSY', 'close');
      closed = true;
      live.delete(key);
      await invoke('close', () => instance.close());
    },
  });
}

export function validThinking(level: unknown): level is Thinking {
  return typeof level === 'string' && ['auto', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(level);
}

export function validModel(model: unknown): model is ModelRef {
  return !!model && typeof model === 'object' && 'provider' in model && 'id' in model &&
    typeof model.provider === 'string' && !!model.provider && typeof model.id === 'string' && !!model.id;
}

export async function checkModel(model?: ModelRef | null) {
  if (model != null && !validModel(model)) throw new ChatError('INVALID_INPUT', 'model');
  const available = await invoke('model', engine.availableModels);
  if (!available.length) throw new ChatError('NO_MODEL', 'model');
  if (model && !available.some(m => m.provider === model.provider && m.id === model.id)) {
    throw new ChatError('MODEL_UNAVAILABLE', 'model');
  }
}

export async function getSkillCatalog(path: string): Promise<SkillCatalog> {
  const cwd = await directory(path, 'skills');
  return invoke('skills', () => skills.getSkillCatalog(cwd));
}

export async function refreshSkills(path: string): Promise<SkillCatalog> {
  const cwd = await directory(path, 'skills');
  return invoke('skills', () => skills.getSkillCatalog(cwd, true));
}

function validSkillKey(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export async function getSkill(path: string, id: string): Promise<SkillDetail> {
  const cwd = await directory(path, 'skills');
  if (!validSkillKey(id)) throw new ChatError('INVALID_INPUT', 'skills');
  return invoke('skills', () => skills.getSkill(cwd, id));
}

export async function setSkillEnabled(path: string, id: string, enabled: boolean, version?: string): Promise<SkillCatalog> {
  const cwd = await directory(path, 'skills');
  if (!validSkillKey(id) || typeof enabled !== 'boolean' || (version !== undefined && !validSkillKey(version))) {
    throw new ChatError('INVALID_INPUT', 'skills');
  }
  return invoke('skills', () => changeSkill(cwd, id, enabled, version));
}

export async function getCatalog(path: string): Promise<Catalog> {
  const cwd = await directory(path, 'catalog');
  return invoke('catalog', () => engine.catalog(cwd));
}

export function getBuiltinCatalog(): Promise<Catalog> {
  return invoke('catalog', () => engine.catalog(null));
}

export async function updateProviderCatalog(path: string, input: Record<string, unknown>) {
  const cwd = await directory(path, 'provider');
  return invoke('provider', () => engine.updateCatalog(cwd, input));
}

export async function setProviderKey(provider: string, key: string | null) {
  if (typeof provider !== 'string' || !provider || (key !== null &&
      (typeof key !== 'string' || !key.trim() || /^[!$]/.test(key.trim()) || /[\r\n]/.test(key)))) {
    throw new ChatError('INVALID_INPUT', 'provider');
  }
  if (key === null) return logoutProvider(provider, true);
  let supplied = false;
  await loginProvider(provider, 'apikey', {
    async ask(step) {
      if (supplied || !step.secret) throw new Error(i18n.errors.interactiveRequired);
      supplied = true;
      return key;
    },
    show() {},
  });
}

export async function loginProvider(provider: string, method: 'oauth' | 'apikey', interaction: LoginInteraction, workspace?: string) {
  if (typeof provider !== 'string' || !provider || !['oauth', 'apikey'].includes(method) ||
      typeof interaction?.ask !== 'function' || typeof interaction.show !== 'function') {
    throw new ChatError('INVALID_INPUT', 'provider');
  }
  if (!await invoke('provider', () => engine.login(provider, method, interaction, workspace))) {
    throw new ChatError('INVALID_INPUT', 'provider');
  }
}

export async function logoutProvider(provider: string, keyOnly = false) {
  if (typeof provider !== 'string' || !provider || !await invoke('provider', () => engine.logout(provider, keyOnly))) {
    throw new ChatError('INVALID_INPUT', 'provider');
  }
}

export async function setDefaultModel(path: string, model: ModelRef) {
  const cwd = await directory(path, 'defaultModel');
  if (!validModel(model) || !await invoke('defaultModel', () => engine.setDefault(cwd, model))) {
    throw new ChatError('INVALID_INPUT', 'defaultModel');
  }
}
