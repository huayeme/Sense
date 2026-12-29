import { i18n } from '../i18n/index.ts';
import { workspaceEntries } from './workspace.ts';

export const archiveEntry = { catId: 'privacy', page: 'archive', title: i18n.settings.archived, detail: i18n.settings.privacy };
export const importEntry = { catId: 'privacy', title: i18n.settings.importChat, detail: i18n.settings.privacy };
export const systemPromptEntry = { catId: 'models', page: 'systemPrompt', title: i18n.prompts.system, detail: i18n.settings.models };
function settingRows(catId: string, section: string, titles: string[]) {
  return titles.map(title => ({ catId, title, section, detail: section }));
}
export interface Setting {catId: string; title: string; detail: string; section?: string; page?: string}
export const searchableSettings: Setting[] = [
  ...[i18n.settings.profile, i18n.settings.avatar, i18n.settings.displayName]
    .map(title => ({ catId: 'general', title, detail: i18n.settings.general })),
  ...[i18n.settings.theme, i18n.settings.greeting, i18n.settings.showThinking, i18n.settings.toolDetails]
    .map(title => ({ catId: 'appearance', title, detail: i18n.settings.appearance })),
  ...settingRows('models', i18n.settings.defaultModel, [i18n.settings.defaultProvider, i18n.settings.defaultModel, i18n.settings.defaultThinking]),
  systemPromptEntry,
  { catId: 'models', title: i18n.settings.compression, detail: i18n.settings.models },
  ...settingRows('models', i18n.settings.compression, [i18n.settings.autoCompress, i18n.settings.reserveTokens, i18n.settings.keepTokens]),
  { catId: 'models', title: i18n.settings.provider, detail: i18n.settings.models },
  ...workspaceEntries,
  archiveEntry,
  importEntry,
  ...settingRows('security', i18n.security.sessions, [i18n.security.duration, i18n.security.current, i18n.security.logout]),
  { catId: 'security', title: i18n.security.change, detail: i18n.security.title },
  { catId: 'advanced', title: i18n.settings.thinkingBudget, detail: i18n.settings.advanced },
  ...settingRows('advanced', i18n.settings.thinkingBudget, [i18n.settings.minimal, i18n.chat.low, i18n.chat.medium, i18n.chat.high]),
  { catId: 'advanced', title: i18n.settings.connection, detail: i18n.settings.advanced },
  ...settingRows('advanced', i18n.settings.connection, [i18n.settings.transport, i18n.settings.warmup]),
  { catId: 'advanced', title: i18n.settings.retryTimeout, detail: i18n.settings.advanced },
  ...settingRows('advanced', i18n.settings.retryTimeout, [i18n.settings.autoRetry, i18n.settings.retries, i18n.settings.retryDelay, i18n.settings.idleTimeout]),
];
