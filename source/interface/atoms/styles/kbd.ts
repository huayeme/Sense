import { typeClass } from '../typography.ts';
import '../typography.css';
import styles from './kbd.module.css';

export const kbdAttributes = { className: `${styles.key} ${typeClass('keyboard')}` };
