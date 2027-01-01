import { i18n } from './i18n/index.ts';

const { models: labels, settings } = i18n;
export const capabilityFields = [
  { key: 'thinking', label: settings.thinking, icon: 'brain' },
  { key: 'image', label: settings.image, icon: 'image' },
  { key: 'classifier', label: labels.classify, icon: 'layers' },
] as const;
export const priceFields = [
  { key: 'input', label: labels.inputPrice },
  { key: 'output', label: labels.outputPrice },
  { key: 'cacheRead', label: labels.cacheInput },
  { key: 'cacheWrite', label: labels.cacheOutput },
] as const;

export type ModelPrices<T = number> = Partial<Record<typeof priceFields[number]['key'], T>>;
export interface ModelSpec {
  id: string;
  name: string;
  contextWindow: number;
  maxTokens: number;
  thinking: boolean;
  image: boolean;
  cost?: ModelPrices;
}
