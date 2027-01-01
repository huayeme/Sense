import { i18n } from './i18n/index.ts';
import { applyTheme } from './preferences.ts';

export type SessionState = { authenticated: boolean; setupRequired: boolean; csrfToken: string; expiresInMs?: number };
export type Authenticate = (setup: boolean, data: { password: string; code?: string }, reset: () => void) => Promise<SessionState>;
export type ModelRef = { provider: string; id: string };
export type Thinking = 'auto' | 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type AuthMethod = 'oauth' | 'apikey';
export interface ModelDraft {
  id: string; name: string; contextWindow: number; maxTokens: number;
  cost?: {input: number; output: number; cacheRead: number; cacheWrite: number};
  thinking: boolean; image: boolean;
}
export interface Model extends ModelDraft {
  levels: Exclude<Thinking, 'auto'>[]; enabled: boolean; selected?: boolean; manual?: boolean;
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
      headers?: {key: string; value: string}[]; models?: ModelDraft[]}
  | {op: 'remove'; provider: string}
  | {op: 'enable'; provider: string; modelId: string; enabled: boolean}
  | {op: 'models'; provider: string; models: ModelDraft[]; previousId?: string}
  | {op: 'removeModel'; provider: string; modelId: string};
export interface Catalog { providers: Provider[]; defaultModel: ModelRef | null; readOnly: boolean }
export type LoginEvent = { type: 'waiting' } | { type: 'notice'; text?: string; url?: string; code?: string }
  | { type: 'prompt'; id: string; label: string; hint?: string; secret: boolean;
      choices?: { id: string; label: string; description?: string }[] };
export type ReadingMode = 'off' | 'collapsed' | 'expanded';
export interface Appearance {
  reading?: Record<'thinking' | 'tools', ReadingMode>;
  theme: 'system' | 'light' | 'dark'; greeting: boolean; thinking: boolean; tools: 'collapsed' | 'expanded';
}
export interface Preferences {
  defaultThinking: Thinking;
  saveThinking(level: Thinking): Promise<void>;
  profile: { displayName: string; avatar?: string | null };
  appearance: Appearance;
  update(...args: ['profile', 'displayName', string] | { [K in Exclude<keyof Appearance, 'reading'>]: ['appearance', K, Appearance[K]] }[Exclude<keyof Appearance, 'reading'>]): Promise<boolean>;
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
  summary?: string; quote?: string; id?: string; question?: string; answer: string; parts: Part[]; pending?: boolean;
  attachments?: (File | { name: string; type: string; size: number; token: string; previewUrl: string })[];
}
export type DraftFile = NonNullable<Turn['attachments']>[number];
export interface MessageDraft {
  text: string; quote?: string; files: DraftFile[]; uncertain?: boolean;
}
export interface SessionUsage {
  contextUsage?: { tokens: number | null; contextWindow: number; percent: number | null };
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  cost: number;
}
export interface Conversation {
  usage?: SessionUsage;
  savedDrafts?: MessageDraft[];
  starred?: boolean; detail?: string; role?: string;
  mode: 'empty' | 'chat'; id?: string; title?: string; time?: string; turns?: Turn[];
  generation?: 'running' | 'error' | 'done' | 'truncated' | 'stopped' | null;
  questionDrafts?: Map<string, { text: string; submitting?: boolean }>;
  editingTurn?: string;
  initialPrompt?: Prompt; messageDraft?: string; quoteDraft?: string; archived?: boolean;
  unread?: boolean; loading?: boolean; sending?: boolean; compaction?: boolean;
  before?: string | null; after?: string | null; paging?: Direction | null;
  thinking?: Thinking; model?: ModelRef | null; selection?: ModelRef | null;
  poll?: ReturnType<typeof setTimeout> | null; upload?: AbortController; stopRequested?: boolean; accepted?: boolean;
}
export interface ViewState {
  preferences: Preferences;
  catalog: Catalog & { status: 'loading' | 'ready' | 'error'; refreshFailed?: boolean };
  active: Conversation;
  workspace: {
    status: 'loading' | 'ready' | 'error';
    name: string; dir: string; policy: 'block' | 'trust'; sessions: Conversation[];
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
  loadPage(direction: Direction): Promise<void>;
  warmRecent(): void;
  scope(item: Conversation): (string | undefined)[];
  compact(item: Conversation, focus?: string): Promise<void>;
  stopReply(item: Conversation): Promise<void>;
  forkTurn(source: Conversation, turn: Turn, action: ForkAction, active: () => boolean): Promise<void>;
  sendMessage(item: Conversation, text: string, files: DraftFile[]): Promise<void>;
  logoutSite(): Promise<void>;
  loadCatalog(force: boolean): Promise<boolean>;
  enabledModels(provider: Provider): Model[];
  changeProvider(change: ProviderChange): Promise<void>;
  resolveThinking(item: Conversation): Thinking;
  resolveModel(selection?: ModelRef | null): ModelRef | undefined;
  logout(provider: string): Promise<void>;
  login(provider: string, method: AuthMethod, signal: AbortSignal, onEvent: (event: LoginEvent) => void): Promise<void>;
  answer(id: string, value: string, signal: AbortSignal): Promise<{ accepted: boolean }>;
  saveDefault(model: ModelRef): Promise<void>;
  mcp(id?: string, reload?: boolean): Promise<McpList>;
  changeMcp(change: McpChange): Promise<McpList>;
  commandMcp(id: string, action: McpCommand, name: string, signal: AbortSignal, onEvent: (event: LoginEvent) => void): Promise<void>;
  extensions(id?: string, reload?: boolean): Promise<ExtensionList>;
  skills(id?: string, reload?: boolean): Promise<SkillList>;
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
  sidebarOpen(): boolean;
  canRestore(): boolean;
  editing(): boolean;
  pageLoading(item: Conversation, direction: Direction, busy: boolean): void;
  savedAnchor(item: Conversation): string | undefined;
  beforeSelection(): void;
  afterSelection(previous: Conversation): void;
  prepareSend(item: Conversation, model: ModelRef | undefined): void;
  recoverDraft(item: Conversation, draft: MessageDraft): void;
  focusComposer(): void;
  updateAnswer(turn: Turn, part: Part): void;
  showError(error: Error): void;
  showCompaction(status: 'done' | 'stopped'): void;
  showLengthLimit(): void;
  resume(): void;
}

export interface SidebarOptions {
  compact: MediaQueryList; frame: HTMLElement; side: HTMLElement; pane: HTMLElement;
  expand: HTMLButtonElement; collapse: HTMLButtonElement; collapseTarget?(): HTMLButtonElement | null; onClose?(): void; warmRecent(): void;
}
export type Layout = typeof import('./desktop/desktop.ts');

const root = document.documentElement;
root.lang = i18n.app.locale;
document.title = i18n.app.name;
const ua = navigator.userAgent;
const desktopSafari = navigator.maxTouchPoints > 1 && /Macintosh/.test(ua);
if (desktopSafari) document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=980');
const compact = matchMedia('(max-width: 53.75em)');
const phone = !desktopSafari && (compact.matches ||
  (matchMedia('(width < 61.25em)').matches && /Mobi|iPhone/i.test(ua)));
root.toggleAttribute('data-mobile', phone);
root.dataset.platform = phone ? 'mobile' : 'desktop';
applyTheme('system');
function fitViewport() {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale !== 1) return;
  const style = document.documentElement.style;
  style.setProperty('--viewport-height', `${viewport.height}px`);
  style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
}
if (phone) {
  window.visualViewport?.addEventListener('resize', fitViewport);
  window.visualViewport?.addEventListener('scroll', fitViewport);
  fitViewport();
  const sheet = document.getElementById('mobileStyles');
  if (sheet instanceof HTMLLinkElement) await new Promise((resolve, reject) => {
    sheet.onload = () => resolve(undefined);
    sheet.onerror = reject;
    sheet.disabled = false;
  });
}
const app = document.getElementById('app')!;
const { showAccess, showRetry } = await import('./access.ts');
const shield = document.createElement('div');
shield.className = 'sense-session-shield';
shield.setAttribute('role', 'status');
const { createSpinner, createSkeleton, createException } = await import('./components/index.ts');
const spinner = createSpinner();
if (app?.hasAttribute('data-missing')) app.replaceChildren(createException('missing', () => location.replace('/interface/')));

export { watchTheme } from './preferences.ts';
export const titles = { app: i18n.app.name, newTitle: i18n.chat.newTitle, justNow: i18n.chat.justNow };
export function preloadAvatar(url: string) { new Image().src = url; }
export function clearView() { document.body.replaceChildren(); }
export function isHidden() { return document.hidden; }
export function showLogin(setup: boolean, authenticate: Authenticate) { showAccess(app, setup, authenticate); }
export function showStartup() {
  const frame = document.createElement('div');
  frame.className = 'sense-app-frame';
  if (phone) frame.classList.add('drawer-mode');
  else {
    const side = document.createElement('aside');
    side.className = 'sense-side';
    side.append(createSkeleton('sidebar'));
    frame.append(side);
  }
  frame.append(createSkeleton('home'));
  app.replaceChildren(frame);
}
export function showExpired(login: () => void) { app.replaceChildren(createException('expired', login)); }
export function showFailure() { showRetry(app); }
export function showShield() {
  root.setAttribute('data-verifying', '');
  shield.replaceChildren(spinner);
  document.body.append(shield);
}
export function showReconnect() {
  shield.replaceChildren(spinner, i18n.access.reconnecting);
}
export function hideShield() {
  shield.remove();
  root.removeAttribute('data-verifying');
  if (phone) fitViewport();
}
export async function mount(state: ViewState, actions: Actions, ready: () => void): Promise<View> {
  const layout = phone ? await import('./mobile/mobile.ts') : await import('./desktop/desktop.ts');
  const [{ mountApp }, mobileUI] = await Promise.all([
    import('./app.ts'), phone ? import('./mobile/assets.ts').then(module => module.loadMobileUI()) : undefined,
  ]);
  app?.replaceChildren();
  const view = mountApp(app, layout, compact, state, actions, mobileUI);
  document.fonts.ready.then(ready);
  return view;
}
