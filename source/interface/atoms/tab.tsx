import type { ComponentProps } from 'react';
import styles from './styles/tab.module.css';

export function TabLayout(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.root} />;
}

export function TabStrip(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.list} />;
}

export function TabButton(props: ComponentProps<'button'>) {
  return <button type="button" {...props} className={styles.tab} />;
}

export function TabPanel(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.panel} />;
}
