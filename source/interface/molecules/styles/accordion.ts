import { collapsibleParts } from '../../atoms/styles/collapsible.ts';
import styles from './accordion.module.css';

export const accordionParts = {
  ...collapsibleParts,
  item: { className: styles.item },
  header: { className: styles.header },
  panel: { className: styles.panel },
};
