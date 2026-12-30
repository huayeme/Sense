import styles from './toggle.module.css';
import { buttonContent } from './button.ts';

export const toggleGroupAttributes = { className: styles.group };
export const toggleContent = buttonContent;

export function toggleAttributes(iconOnly: boolean) {
  return { className: styles.toggle, 'data-icon-only': iconOnly || undefined };
}
