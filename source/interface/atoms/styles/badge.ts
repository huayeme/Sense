import { typeClass } from '../typography.ts';
import '../typography.css';
import styles from './badge.module.css';

export type BadgeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';

export function badgeAttributes(tone: BadgeTone) {
  return { className: `${styles.badge} ${typeClass('badge')}`, 'data-tone': tone };
}
