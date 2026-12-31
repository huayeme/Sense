import styles from './radio-group.module.css';
import choice from '../../atoms/styles/choice.module.css';

export const radioParts = {
  field: { className: styles.field },
  title: { className: styles.title },
  group: { className: styles.group },
  segments: { className: styles.segments },
  segment: { className: styles.segment },
  label: { className: choice.label },
  root: { className: styles.radio },
  indicator: { className: styles.indicator },
};
