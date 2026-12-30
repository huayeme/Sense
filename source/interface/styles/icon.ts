import tokens from './design-tokens.css' with { type: 'css' };
import sheet from './icon.css' with { type: 'css' };

document.adoptedStyleSheets.push(tokens);

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled';

export function applyIconStyle(root: ShadowRoot, size: IconSize, tone: IconTone) {
  const svg = root.querySelector('svg')!;
  svg.dataset.size = size;
  svg.dataset.tone = tone;
  root.adoptedStyleSheets = [sheet];
}
