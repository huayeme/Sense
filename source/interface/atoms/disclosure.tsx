import type { ComponentProps } from 'react';
import { Icon } from './icon.tsx';
import styles from './styles/collapsible.module.css';

export function DisclosureList(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.root} />;
}

export function DisclosureItem(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.item} />;
}

export function DisclosureHeading(props: ComponentProps<'h3'>) {
  return <h3 {...props} className={styles.header} />;
}

export function DisclosureButton({ children, ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" {...props} className={styles.trigger}>
      <span>{children}</span>
      <span className={styles.arrow}><Icon name="chevronDown" size="sm" tone="inherit" /></span>
    </button>
  );
}

export function DisclosurePanel({ grouped, children, ...props }: ComponentProps<'div'> & { grouped?: boolean }) {
  return (
    <div {...props} className={grouped ? styles.grouped : styles.panel}>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
