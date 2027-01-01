import type { ComponentProps } from 'react';
import { Icon } from './icon.tsx';
import styles from './styles/select.module.css';

type BoxProps = ComponentProps<'div'>;

export function OptionList(props: BoxProps) {
  return <div {...props} className={styles.list} />;
}

export function EmptyOption(props: BoxProps) {
  return <div {...props} className={styles.empty} />;
}

export function OptionRow({ action, grouped, ...props }: BoxProps & { action?: boolean; grouped?: boolean }) {
  return <div {...props} data-grouped={grouped || undefined} className={action ? styles.action : styles.item} />;
}

export function OptionLabel(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.optionLabel} />;
}

export function OptionCheck(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.icon}><Icon name="check" size="sm" tone="inherit" /></span>;
}

export function SubmenuArrow() {
  return <span className={styles.arrow}><Icon name="chevronRight" size="sm" tone="inherit" /></span>;
}

export function Shortcut({ children }: { children: string }) {
  return <kbd className={styles.shortcut} aria-hidden="true">{children}</kbd>;
}
