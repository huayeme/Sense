import type { Actions, Catalog, Thinking } from '../index.ts';
import { i18n } from '../i18n/index.ts';

const { chat, settings } = i18n;
export const thinkingLevels: { value: Exclude<Thinking, 'auto'>; label: string }[] = [
  { value: 'off', label: settings.off },
  { value: 'minimal', label: settings.minimal },
  { value: 'low', label: chat.low },
  { value: 'medium', label: chat.medium },
  { value: 'high', label: chat.high },
  { value: 'xhigh', label: chat.extraHigh },
  { value: 'max', label: settings.maximum },
];

export function modelGroups(catalog: Catalog, actions: Pick<Actions, 'enabledModels'>) {
  return catalog.providers.filter(p => p.connected).map(p => ({
    id: p.id, label: p.name,
    items: actions.enabledModels(p).map(m => ({
      value: p.id + '/' + m.id,
      levels: m.thinking ? thinkingLevels.filter(option => m.levels.includes(option.value)) : [],
      label: m.name || m.id, ref: { provider: p.id, id: m.id },
    })),
  })).filter(group => group.items.length);
}
