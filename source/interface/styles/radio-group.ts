import styles from './radio-group.module.css';
import choice from './choice.module.css';

export const radioParts = {
  field: { className: styles.field },
  title: { className: styles.title },
  group: { className: styles.group },
  label: { className: choice.label },
  root: { className: styles.radio },
  indicator: { className: styles.indicator },
};
