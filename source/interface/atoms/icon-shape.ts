import { ICONS, type IconName } from '../icons/index.ts';

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled' | 'inherit';

export interface IconProps {
  name: IconName;
  size?: IconSize;
  tone?: IconTone;
}

export function iconShape({ name, size = 'md', tone = 'default' }: IconProps) {
  if (!Object.hasOwn(ICONS, name)) throw new TypeError(`Unknown icon: ${name}`);
  return {
    attributes: { viewBox: '0 0 20 20', 'aria-hidden': true, focusable: false, 'data-size': size, 'data-tone': tone },
    className: 'sense-icon',
    paths: ICONS[name],
  };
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
