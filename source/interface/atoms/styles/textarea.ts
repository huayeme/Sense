import { typeClass } from '../typography.ts';
import '../typography.css';
import styles from './textarea.module.css';

export const textareaParts = {
  control: { className: styles.control },
  message: { className: `${styles.control} ${typeClass('message')}` },
};
