import styles from './choice.module.css';

const label = { className: styles.label };

export const checkboxParts = {
  label,
  root: { className: styles.checkbox },
  indicator: { className: styles.indicator },
};

export const switchParts = {
  label,
  root: { className: styles.track },
  thumb: { className: styles.thumb },
};
