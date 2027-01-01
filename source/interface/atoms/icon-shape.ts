import { ICONS, type IconName } from '../icons/index.ts';

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled' | 'inherit';

export interface IconProps {
  name: IconName;
  size?: IconSize;
  tone?: IconTone;
}

// JSX and static Markdown/DOM share one set of SVG attributes and geometry.
export function iconShape({ name, size = 'md', tone = 'default' }: IconProps) {
  if (!Object.hasOwn(ICONS, name)) throw new TypeError(`Unknown icon: ${name}`);
  return {
    attributes: { viewBox: '0 0 20 20', 'aria-hidden': true, focusable: false, 'data-size': size, 'data-tone': tone },
    className: 'sense-icon',
    paths: ICONS[name],
  };
}

const markup = new Map<string, string>();
export function iconMarkup(name: string, size: IconSize = 'md') {
  if (!Object.hasOwn(ICONS, name)) return '';
  const key = `${size}:${name}`;
  const cached = markup.get(key);
  if (cached) return cached;
  const { attributes, className, paths } = iconShape({ name: name as IconName, size, tone: 'inherit' });
  const attrs = Object.entries(attributes).map(([key, value]) => `${key}="${value}"`).join(' ');
  const svg = `<svg class="${className}" ${attrs}>${paths}</svg>`;
  markup.set(key, svg);
  return svg;
}

const monochrome = new Set([
  'baseten', 'github-copilot', 'moonshotai', 'openai', 'opencode', 'openrouter',
  'typesafe', 'vercel-ai-gateway', 'xai', 'xiaomi', 'zai',
]);

export function providerIconAttributes(size: IconSize, name: string) {
  return { className: 'sense-icon sense-provider-icon', 'data-size': size, 'data-monochrome': monochrome.has(name) || undefined };
}

export type SpinnerSize = 'sm' | 'md' | 'lg';

export function spinnerAttributes(size: SpinnerSize = 'md') {
  return { className: 'sense-spinner', 'data-size': size };
}
