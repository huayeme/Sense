import styles from './icon.module.css';

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconTone = 'default' | 'muted' | 'disabled' | 'inherit';

export function iconAttributes(size: IconSize, tone: IconTone) {
  return { className: styles.icon, 'data-size': size, 'data-tone': tone };
}
