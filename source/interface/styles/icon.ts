import tokens from './design-tokens.css' with { type: 'css' };
import icon from './icon.css' with { type: 'css' };

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled';

export function applyIconStyle(root: ShadowRoot, graphic: Element, size: IconSize, tone: IconTone) {
  root.adoptedStyleSheets = [tokens, icon];
  graphic.setAttribute('data-size', size);
  graphic.setAttribute('data-tone', tone);
}
