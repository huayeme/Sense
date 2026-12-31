import styles from './combobox.module.css';
import { selectParts } from '../../atoms/styles/select.ts';

export const comboboxParts = {
  group: { className: styles.group },
  input: { className: styles.input },
  trigger: { className: styles.trigger },
  positioner: selectParts.positioner,
  popup: selectParts.popup,
  empty: { className: styles.empty },
  list: { className: styles.list },
  item: selectParts.item,
  indicator: selectParts.icon,
};
