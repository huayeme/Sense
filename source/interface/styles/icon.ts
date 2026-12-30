import styles from './icon.module.css';

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled' | 'inherit';

export function iconAttributes(size: IconSize, tone: IconTone) {
  return { className: styles.icon, 'data-size': size, 'data-tone': tone };
}

const monochrome = new Set([
  'baseten', 'github-copilot', 'moonshotai', 'openai', 'opencode', 'openrouter',
  'typesafe', 'vercel-ai-gateway', 'xai', 'xiaomi', 'zai',
]);

export function providerIconAttributes(size: IconSize, name: string) {
  return { className: styles.provider, 'data-size': size, 'data-monochrome': monochrome.has(name) || undefined };
}
