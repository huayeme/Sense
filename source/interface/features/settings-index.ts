import type { IconName } from '../icons/index.ts';
import { i18n } from '../i18n/index.ts';

type Category = { id: string; label: string; icon: IconName; startsGroup?: boolean };

const s = i18n.settings, w = i18n.workspace;
export const categories: Category[] = [
  { id: 'user', label: s.user, icon: 'user' },
  { id: 'appearance', label: s.appearance, icon: 'palette' },
  { id: 'general', label: s.general, icon: 'sliders' },
  { id: 'models', label: s.models, icon: 'cpu', startsGroup: true },
  { id: 'voice', label: s.voice, icon: 'microphone' },
  { id: 'resources', label: w.extensions, icon: 'plug' },
  { id: 'mcp', label: i18n.mcp.title, icon: 'server' },
  { id: 'workspace', label: s.workspace, icon: 'folder', startsGroup: true },
  { id: 'privacy', label: s.privacy, icon: 'database', startsGroup: true },
  { id: 'security', label: i18n.security.title, icon: 'shield' },
  { id: 'advanced', label: s.advanced, icon: 'wrench' },
  { id: 'about', label: s.about, icon: 'info' },
];

export const archiveEntry = { catId: 'privacy', page: 'archive', title: s.archived, detail: s.privacy };
export const importEntry = { catId: 'privacy', key: 'import', title: s.importChat, detail: s.privacy };
export const systemPromptEntry = { catId: 'general', page: 'systemPrompt', title: i18n.prompts.system, detail: s.general };
export type Setting = {catId: string; title: string; detail?: string; aliases?: string[]} &
  ({key: string; page?: never} | {key?: never; page: string});
function rows(catId: string, detail: string, fields: Record<string, string>): Setting[] {
  return Object.entries(fields).map(([key, title]) => ({ catId, title, key, detail }));
}
export const searchableSettings: Setting[] = [
  ...categories.map(({ id, label }) => ({ catId: id, key: id, title: label })),
  ...rows('user', s.user, { avatar: s.avatar, displayName: s.displayName }),
  ...rows('appearance', s.appearance, { theme: s.theme, greeting: s.greeting, showThinking: s.showThinking, toolDetails: s.toolDetails }),
  { catId: 'general', key: 'defaultModel', title: s.defaultModel, aliases: [s.defaultProvider], detail: s.general },
  ...rows('general', s.general, { defaultThinking: s.defaultThinking }),
  { catId: 'general', key: 'enterBehavior', title: s.enterBehavior, aliases: [i18n.ui.enter, s.newline, i18n.chat.send], detail: s.general },
  ...rows('general', s.enterBehavior, { computer: s.computer, handheld: s.handheld }),
  systemPromptEntry,
  ...rows('models', s.models, { custom: i18n.providers.custom }),
  ...rows('workspace', s.workspace, { name: w.name, directory: w.directory, chats: w.chats, trustPolicy: w.trustPolicy }),
  { catId: 'workspace', key: 'switch', title: w.switchWorkspace, detail: s.workspace },
  { catId: 'workspace', page: 'prompt', title: i18n.prompts.project, detail: s.workspace },
  archiveEntry, importEntry,
  ...rows('security', i18n.security.sessions, { duration: i18n.security.duration, logout: i18n.security.logout }),
  ...rows('security', i18n.security.title, { change: i18n.security.change }),
  ...rows('advanced', s.advanced, { thinkingBudget: s.thinkingBudget, connection: s.connection, retryTimeout: s.retryTimeout }),
  ...rows('advanced', s.thinkingBudget, { customBudgets: i18n.advanced.customBudgets, minimal: s.minimal, low: i18n.chat.low, medium: i18n.chat.medium, high: i18n.chat.high }),
  ...rows('advanced', s.connection, { transport: s.transport, warmup: s.warmup }),
  ...rows('advanced', s.retryTimeout, { autoRetry: s.autoRetry, maxRetries: s.retries, baseDelayMs: s.retryDelay, httpIdleTimeoutMs: s.idleTimeout }),
];
