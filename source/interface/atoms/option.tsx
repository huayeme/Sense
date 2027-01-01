import type { ComponentProps } from 'react';
import { Icon } from './icon.tsx';
import styles from './styles/select.module.css';

type BoxProps = ComponentProps<'div'>;

export function OptionList({ flush, ...props }: BoxProps & { flush?: boolean }) {
  return <div {...props} data-flush={flush || undefined} className={styles.list} />;
}

function revealOverflow(el: HTMLElement) {
  if (el.scrollWidth > el.clientWidth) el.title = el.textContent ?? '';
  else el.removeAttribute('title');
}

export function OptionGroupLabel({ title, onMouseEnter, ...props }: BoxProps) {
  return (
    <div
      {...props}
      title={title}
      className={styles.groupLabel}
      onMouseEnter={event => {
        onMouseEnter?.(event);
        if (title === undefined) revealOverflow(event.currentTarget);
      }}
    />
  );
}

export function EmptyOption(props: BoxProps) {
  return <div {...props} className={styles.empty} />;
}

export function OptionRow({ action, compact, grouped, contained, tone, ...props }: BoxProps & { action?: boolean; compact?: boolean; grouped?: boolean; contained?: boolean; tone?: 'danger' }) {
  return <div {...props} data-compact={compact || undefined} data-grouped={grouped || undefined} data-contained={contained || undefined} data-tone={tone} className={action ? styles.action : styles.item} />;
}

export function OptionLabel({ title, onMouseEnter, ...props }: ComponentProps<'span'>) {
  return (
    <span
      {...props}
      title={title}
      className={styles.optionLabel}
      onMouseEnter={event => {
        onMouseEnter?.(event);
        if (title === undefined) revealOverflow(event.currentTarget);
      }}
    />
  );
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
