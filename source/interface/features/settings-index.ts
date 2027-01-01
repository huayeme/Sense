import type { IconName } from '../icons/index.ts';
import { i18n } from '../i18n/index.ts';

type Category = { id: string; label: string; icon: IconName; startsGroup?: boolean };

export const categories: Category[] = [
  { id: 'general', label: i18n.settings.general, icon: 'sliders' },
  { id: 'appearance', label: i18n.settings.appearance, icon: 'palette', startsGroup: true },
  { id: 'models', label: i18n.settings.models, icon: 'cpu' },
  { id: 'workspace', label: i18n.settings.workspace, icon: 'folder' },
  { id: 'privacy', label: i18n.settings.privacy, icon: 'database', startsGroup: true },
  { id: 'security', label: i18n.security.title, icon: 'shield' },
  { id: 'advanced', label: i18n.settings.advanced, icon: 'wrench' },
];

const mobile = i18n.mobile;
export const mobileCategories: Category[] = [
  { id: 'user', label: mobile.user, icon: 'user' },
  { id: 'appearance', label: i18n.settings.appearance, icon: 'palette' },
  { id: 'general', label: mobile.general, icon: 'sliders' },
  { id: 'models', label: i18n.settings.models, icon: 'cpu', startsGroup: true },
  { id: 'voice', label: mobile.voice, icon: 'microphone' },
  { id: 'workspace', label: i18n.settings.workspace, icon: 'folder' },
  { id: 'privacy', label: i18n.settings.privacy, icon: 'database', startsGroup: true },
  { id: 'security', label: i18n.security.title, icon: 'shield' },
  { id: 'advanced', label: i18n.settings.advanced, icon: 'wrench' },
  { id: 'about', label: mobile.about, icon: 'info' },
];

export function target(key: string, node: HTMLElement) {
  node.dataset.settingKey = key;
  return node;
}

export const archiveEntry = { catId: 'privacy', page: 'archive', title: i18n.settings.archived, detail: i18n.settings.privacy };
export const importEntry = { catId: 'privacy', key: 'import', title: i18n.settings.importChat, detail: i18n.settings.privacy };
export const systemPromptEntry = { catId: 'models', page: 'systemPrompt', title: i18n.prompts.system, detail: i18n.settings.models };
export type Setting = {catId: string; title: string; detail: string} &
  ({key: string; page?: never} | {key?: never; page: string});
function rows(catId: string, detail: string, fields: Record<string, string>): Setting[] {
  return Object.entries(fields).map(([key, title]) => ({ catId, title, key, detail }));
}
const s = i18n.settings, w = i18n.workspace;
export const searchableSettings: Setting[] = [
  ...rows('general', s.general, { profile: s.profile, avatar: s.avatar, displayName: s.displayName }),
  ...rows('appearance', s.appearance, { theme: s.theme, greeting: s.greeting, showThinking: s.showThinking, toolDetails: s.toolDetails }),
  ...rows('models', s.defaultModel, { defaultProvider: s.defaultProvider, defaultModel: s.defaultModel, defaultThinking: s.defaultThinking }),
  systemPromptEntry,
  ...rows('models', s.models, { compression: s.compression, provider: s.provider }),
  ...rows('models', s.compression, { autoCompress: s.autoCompress, reserveTokens: s.reserveTokens, keepRecentTokens: s.keepTokens }),
  ...rows('workspace', w.current, { workspace: s.workspace }),
  ...rows('workspace', s.workspace, { name: w.name, directory: w.directory, chats: w.chats, trustPolicy: w.trustPolicy }),
  { catId: 'workspace', page: 'switch', title: w.switchWorkspace, detail: s.workspace },
  { catId: 'workspace', page: 'prompt', title: i18n.prompts.project, detail: s.workspace },
  { catId: 'workspace', page: 'mcp', title: i18n.mcp.title, detail: s.workspace },
  { catId: 'workspace', page: 'resources', title: w.extensions, detail: s.workspace },
  archiveEntry, importEntry,
  ...rows('security', i18n.security.sessions, { duration: i18n.security.duration, current: i18n.security.current, logout: i18n.security.logout }),
  ...rows('security', i18n.security.title, { change: i18n.security.change }),
  ...rows('advanced', s.advanced, { thinkingBudget: s.thinkingBudget, connection: s.connection, retryTimeout: s.retryTimeout }),
  ...rows('advanced', s.thinkingBudget, { minimal: s.minimal, low: i18n.chat.low, medium: i18n.chat.medium, high: i18n.chat.high }),
  ...rows('advanced', s.connection, { transport: s.transport, warmup: s.warmup }),
  ...rows('advanced', s.retryTimeout, { autoRetry: s.autoRetry, maxRetries: s.retries, baseDelayMs: s.retryDelay, httpIdleTimeoutMs: s.idleTimeout }),
];

export const mobileSettings: Setting[] = [
  ...mobileCategories.map(({ id, label }) => ({ catId: id, key: id, title: label, detail: i18n.chat.systemSettings })),
  ...rows('user', mobile.user, { avatar: s.avatar, displayName: mobile.name }),
  ...rows('appearance', s.appearance, { theme: mobile.theme, showThinking: mobile.thinking, toolDetails: mobile.tools }),
  ...searchableSettings.filter(item => ['privacy', 'advanced', 'workspace', 'security'].includes(item.catId)
    && item.key !== 'current' && item.key !== 'workspace'),
  ...rows('models', s.models, { custom: mobile.custom }),
];
