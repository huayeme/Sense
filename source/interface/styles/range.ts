import styles from './range.module.css';

const rangeParts = {
  root: { className: styles.root },
  label: { className: styles.label },
  value: { className: styles.value },
  indicator: { className: styles.indicator },
};

export const sliderParts = {
  ...rangeParts,
  control: { className: styles.control },
  track: { className: styles.track },
  thumb: { className: styles.thumb },
};

export const progressParts = {
  ...rangeParts,
  track: { className: styles.progressTrack },
};

export const meterParts = progressParts;
