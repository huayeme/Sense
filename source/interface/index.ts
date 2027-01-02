import type { ModelSpec } from './model-fields.ts';
import { i18n } from './i18n/index.ts';
import { applyTheme } from './preferences.ts';

export type SessionState = { authenticated: boolean; setupRequired: boolean; csrfToken: string; expiresInMs?: number };
export type Authenticate = (setup: boolean, data: { password: string; code?: string }) => Promise<'accepted' | 'uncertain' | 'changed'>;
export type ModelRef = { provider: string; id: string };
export type Thinking = 'auto' | 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type AuthMethod = 'oauth' | 'apikey';
export interface Model extends ModelSpec {
  levels: Exclude<Thinking, 'auto'>[]; defaultThinking?: Exclude<Thinking, 'auto'>; enabled: boolean; selected?: boolean; manual?: boolean;
}
export interface Provider {
  id: string; name: string; supports: AuthMethod[]; connected: boolean;
  custom?: boolean; protocol?: string; baseUrl?: string; hasKey?: boolean; headerNames?: string[];
  connection?: AuthMethod | 'local'; canAddModels?: boolean;
  authorization?: { url?: string; expires?: number };
  authMode?: AuthMethod; removable: boolean; models: Model[];
}
export type ProviderChange =
  | {op: 'save'; provider?: string; name: string; protocol: string; baseUrl: string; key?: string; local?: true;
      headers?: {key: string; value: string}[]; models?: ModelSpec[]}
  | {op: 'remove'; provider: string}
  | {op: 'connection'; provider: string; action: 'removeKey' | 'disableLocal' | 'enableLocal'}
  | {op: 'enable'; provider: string; modelId: string; enabled: boolean}
  | {op: 'models'; provider: string; models: ModelSpec[]; previousId?: string}
  | {op: 'removeModel'; provider: string; modelId: string};
export interface Catalog { providers: Provider[]; defaultModel: ModelRef | null; readOnly: boolean }
export type LoginEvent = { type: 'waiting' } | { type: 'notice'; text?: string; url?: string; code?: string }
  | { type: 'prompt'; id: string; label: string; hint?: string; secret: boolean;
      choices?: { id: string; label: string; description?: string }[] };
export type BudgetLevel = 'minimal' | 'low' | 'medium' | 'high';
export interface AdvancedSettings {
  budgets: Partial<Record<BudgetLevel, number>>;
  suggested: Record<BudgetLevel, number>;
  transport: 'auto' | 'sse' | 'websocket' | 'websocket-cached';
  cacheWarming: 'off' | 'streaming' | 'idle';
  httpIdleTimeoutMs: number; providerTimeoutMs?: number;
  retryEnabled: boolean; maxRetries: number; baseDelayMs: number;
}
export type AdvancedChange =
  | { key: BudgetLevel | 'maxRetries' | 'baseDelayMs' | 'httpIdleTimeoutMs'; value: number }
  | { key: 'customBudgets' | 'retryEnabled'; value: boolean }
  | { key: 'transport'; value: AdvancedSettings['transport'] }
  | { key: 'cacheWarming'; value: AdvancedSettings['cacheWarming'] }
  | { key: 'reset'; value: true };
export type ReadingMode = 'off' | 'collapsed' | 'expanded';
export interface Appearance {
  theme: 'system' | 'light' | 'dark'; greeting: boolean; thinking: ReadingMode; tools: ReadingMode;
}
export type AppearanceChange = ['theme', Appearance['theme']] | ['greeting', boolean] | ['thinking' | 'tools', ReadingMode];
export type EnterBehavior = 'send' | 'newline';
export type EnterDevice = 'computer' | 'handheld';
export interface Preferences {
  enter: Record<EnterDevice, EnterBehavior>;
  saveEnter(device: EnterDevice, behavior: EnterBehavior): Promise<void>;
  defaultThinking: Thinking;
  saveThinking(level: Thinking): Promise<void>;
  profile: { displayName: string; avatar?: string | null };
  appearance: Appearance;
  update(...args: ['profile', 'displayName', string] | ['appearance', ...AppearanceChange]): Promise<boolean>;
  setAvatar(image: string | null): Promise<void>;
}
export type McpCommand = 'login' | 'logout' | 'reconnect';
export type McpChange = { action: 'add' | 'remove' | 'enabled' | 'exposure'; name: string; value?: unknown };
export interface McpList {
  errors: string[];
  servers: { name: string; transport: string; enabled: boolean; exposure: string; description?: string }[];
  connections?: { name: string; state?: string; oauth: boolean;
    tools: { name: string; description: string; exposure: string }[] }[] | null;
}
export type ResourceInfo = { path: string; enabled: boolean; source: string; scope: string; origin: string };
export type Skill = { path: string; name: string; description: string; manualOnly: boolean };
export type Extension = { path: string; commands: string[]; tools: string[] };
export type ExtensionList = Pick<SkillList, 'catalog' | 'diagnostics'> & {extensions: Extension[]};
export type SkillList = { catalog: ResourceInfo[]; skills: Skill[]; diagnostics: {message: string; path?: string}[] };
export type PromptTemplate = { name: string; description: string; argumentHint?: string };
export type PromptScope = 'session' | 'project' | 'system';
export type Prompt = { enabled: boolean; body: string };
export type Direction = 'before' | 'after';
export type Tool = { id: string; name: string; args: Record<string, unknown>; status: 'running' | 'done' | 'failed' | 'stopped' };
export type Part = { text: string } & ({ role: 'assistant' } | { role: 'thinking' } | ({ role: 'tool' } & Tool));
export interface Turn {
  summary?: string; quote?: string; id?: string; question?: string; answer: string; parts: Part[]; pending?: boolean; truncated?: boolean;
  attachments?: (File | { name: string; type: string; size: number; token: string; previewUrl: string })[];
}
export type DraftFile = NonNullable<Turn['attachments']>[number];
export interface MessageDraft {
  text: string; quote?: string; files: DraftFile[]; error?: Error;
  receipt?: { key: string; status: 'unknown' | 'running' };
}
export interface SessionUsage {
  contextUsage?: { tokens: number | null; contextWindow: number; percent: number | null };
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  cost: number;
}
export interface Conversation {
  usage?: SessionUsage;
  savedDrafts?: MessageDraft[]; draftError?: Error;
  starred?: boolean; detail?: string; role?: string;
  mode: 'empty' | 'chat'; id?: string; title?: string; time?: string; turns?: Turn[];
  generation?: 'running' | 'error' | 'done' | 'truncated' | 'stopped' | null;
  questionDrafts?: Map<string, { text: string; submitting?: boolean; error?: string }>;
  editingTurn?: string;
  initialPrompt?: Prompt; messageDraft?: string; quoteDraft?: string; archived?: boolean;
  unread?: 'completed' | 'failed'; loading?: boolean; sending?: boolean; compaction?: boolean;
  before?: string | null; after?: string | null;
  paging?: { direction: Direction; automatic: boolean } | null;
  failedPages?: Partial<Record<Direction, { cursor: string; automatic: boolean }>>;
  thinking?: Thinking; model?: ModelRef | null; selection?: ModelRef | null;
  poll?: ReturnType<typeof setTimeout> | null; upload?: AbortController; stopRequested?: boolean; accepted?: boolean;
}
export interface ViewState {
  preferences: Preferences;
  catalog: Catalog & { status: 'loading' | 'ready' | 'error'; refreshFailed?: boolean };
  active: Conversation;
  workspace: {
    status: 'loading' | 'ready' | 'error';
    name: string; dir: string; projectTrusted?: boolean; sessions: Conversation[];
    packages: {name: string; managed: boolean}[];
  };
}
export interface ConversationActions {
  rename(item: Conversation, title: string): Promise<string>;
  draft(item: Conversation, text: string): void;
  quote(item: Conversation, text: string): void;
  selectModel(item: Conversation, model: ModelRef): void;
  setThinking(item: Conversation, level: Thinking): void;
  preparePrompt(item: Conversation, prompt: Prompt): void;
}
export interface SearchMatch { id: string; title: string; updatedAt: number; turn: string; role: 'user' | 'assistant' | 'title'; text: string }
export type ForkAction = 'question' | 'reply' | 'regenerate' | { edit: string };
export interface Actions extends ConversationActions {
  searchMessages(query: string, signal: AbortSignal): Promise<{hits: SearchMatch[]; partial: boolean}>;
  locate(item: Conversation, turn: string, signal: AbortSignal): Promise<() => void>;
  retryWorkspace(): void;
  selectSession(item: Conversation | null): void;
  loadHistory(item: Conversation): void;
  loadPage(direction: Direction, automatic?: boolean): Promise<void>;
  warmRecent(): void;
  scope(item: Conversation): (string | undefined)[];
  compact(item: Conversation, focus?: string): Promise<void>;
  stopReply(item: Conversation): Promise<void>;
  forkTurn(source: Conversation, turn: Turn, action: ForkAction, active: () => boolean): Promise<void>;
  sendMessage(item: Conversation, text: string, files: DraftFile[]): Promise<void>;
  logoutSite(): Promise<void>;
  sessionExpiresAt(): number | undefined;
  loadCatalog(force: boolean, background?: boolean): Promise<boolean>;
  enabledModels(provider: Provider): Model[];
  changeProvider(change: ProviderChange): Promise<void>;
  resolveThinking(item: Conversation): Exclude<Thinking, 'auto'> | undefined;
  resolveModel(selection?: ModelRef | null): ModelRef | undefined;
  logout(provider: string): Promise<void>;
  login(provider: string, method: AuthMethod, signal: AbortSignal, onEvent: (event: LoginEvent) => void): Promise<void>;
  answer(id: string, value: string, signal: AbortSignal): Promise<{ accepted: boolean }>;
  saveDefault(model: ModelRef): Promise<void>;
  readAdvanced(signal: AbortSignal): Promise<AdvancedSettings>;
  changeAdvanced(change: AdvancedChange): Promise<AdvancedSettings>;
  mcp(id?: string, reload?: boolean): Promise<McpList>;
  changeMcp(change: McpChange): Promise<McpList>;
  commandMcp(id: string, action: McpCommand, name: string, signal: AbortSignal, onEvent: (event: LoginEvent) => void): Promise<void>;
  extensions(id?: string, reload?: boolean): Promise<ExtensionList>;
  skills(id?: string, reload?: boolean): Promise<SkillList>;
  previewSkills(apply: (page: SkillList) => void): () => void;
  skill(path: string, id?: string): Promise<Skill & {body: string}>;
  setResource(kind: 'skills' | 'extensions', path: string, enabled: boolean): Promise<ResourceInfo[]>;
  templates(id?: string, reload?: boolean): Promise<PromptTemplate[]>;
  createTemplate(name: string, markdown: string): Promise<void>;
  readPrompt(scope: PromptScope, id?: string, signal?: AbortSignal): Promise<Prompt>;
  savePrompt(scope: PromptScope, id: string | undefined, draft: Prompt): Promise<void>;
}
export interface View {
  syncWorkspace(): void;
  renderSessions(): void;
  renderAppFrame(preserve?: boolean, follow?: boolean): void;
  syncModel(): void;
  reloadModels(force?: boolean): Promise<void>;
  syncSession(item: Conversation): void;
  syncSavedDraft(item: Conversation): void;
  sidebarOpen(): boolean;
  canRestore(): boolean;
  editing(): boolean;
  pageLoading(item: Conversation): void;
  savedAnchor(item: Conversation): string | undefined;
  beforeSelection(): void;
  afterSelection(previous: Conversation): void;
  prepareSend(item: Conversation, model: ModelRef | undefined): void;
  recoverDraft(item: Conversation, draft: MessageDraft): void;
  focusComposer(): void;
  updateAnswer(turn: Turn, part: Part): void;
  showError(error: Error, item?: Conversation): void;
  showLiveReconnect(visible: boolean): void;
  showCompaction(item: Conversation, status: 'done' | 'stopped' | 'tooShort' | 'alreadyCompacted'): void;
  resume(): void;
}

const root = document.documentElement;
root.lang = i18n.app.locale;
document.title = i18n.app.name;
const compact = matchMedia('(max-width: 53.75em)');
function syncLayout() {
  root.dataset.platform = compact.matches ? 'mobile' : 'desktop';
}
applyTheme('system');
syncLayout();
compact.addEventListener('change', syncLayout);
const app = document.getElementById('app')!;
const entry = app.hasAttribute('data-site') ? await import('./app.js') : await import('./access.js');
const access = entry.createAccess(app);
if (app.hasAttribute('data-missing')) access.exception('missing', () => access.navigate('/interface/'));

export { watchTheme } from './preferences.ts';
export const titles = { app: i18n.app.name, user: i18n.chat.user, newTitle: i18n.chat.newTitle, justNow: i18n.chat.justNow };
export function preloadAvatar(url: string) { new Image().src = url; }
export const leaveSite = access.leave;
export const enterSite = () => access.navigate('./');
export function isHidden() { return document.hidden; }
export function onVisible(callback: () => void) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) callback(); });
}
export const showLogin = access.login;
export const showStartup = access.startup;
export function showExpired(login: () => void) { access.exception('expired', login); }
export function showFailure() { access.exception('home', () => access.navigate()); }
export function showShield() { access.shield(true); }
export function showReconnect() { access.shield(true, true); }
export function hideShield() { access.shield(false); }
export async function mount(state: ViewState, actions: Actions, ready: () => void): Promise<View> {
  const { mountApp } = await import('./app.js');
  access.release();
  const view = mountApp(app, compact, state, actions);
  document.fonts.ready.then(ready);
  return view;
}
