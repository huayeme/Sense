import { inputParts } from '../../atoms/styles/input.ts';
import styles from './field-actions.module.css';

export const fieldActionParts = {
  control: inputParts.control,
  icon: inputParts.icon,
  withAction: { className: styles.withAction },
  action: { className: styles.action },
};
