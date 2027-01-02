import type { ComponentProps } from 'react';
import { Icon } from './icon.tsx';
import { syncOverflowTitle } from './overflow-title.ts';
import styles from './styles/select.module.css';

type BoxProps = ComponentProps<'div'>;

export function OptionList({ flush, ...props }: BoxProps & { flush?: boolean }) {
  return <div {...props} data-flush={flush || undefined} className={styles.list} />;
}

export function MenuPage(props: BoxProps) {
  return <div {...props} className={styles.menuPage} />;
}

export function OptionGroupLabel({ title, onMouseEnter, ...props }: BoxProps) {
  return (
    <div
      {...props}
      title={title}
      className={styles.groupLabel}
      onMouseEnter={event => {
        onMouseEnter?.(event);
        if (title === undefined) syncOverflowTitle(event.currentTarget);
      }}
    />
  );
}

export function EmptyOption(props: BoxProps) {
  return <div {...props} className={styles.empty} />;
}

export function OptionRow({ action, compact, grouped, contained, destructive, ...props }: BoxProps & {
  action?: boolean; compact?: boolean; grouped?: boolean; contained?: boolean; destructive?: boolean;
}) {
  return <div {...props} data-compact={compact || undefined} data-grouped={grouped || undefined}
    data-contained={contained || undefined} data-destructive={destructive || undefined} className={action ? styles.action : styles.item} />;
}

export function OptionLabel({ title, onMouseEnter, ...props }: ComponentProps<'span'>) {
  return (
    <span
      {...props}
      title={title}
      className={styles.optionLabel}
      onMouseEnter={event => {
        onMouseEnter?.(event);
        if (title === undefined) syncOverflowTitle(event.currentTarget);
      }}
    />
  );
}

export function OptionCheck(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.icon}><Icon name="check" size="sm" tone="inherit" /></span>;
}

export function SubmenuArrow({ back = false }: { back?: boolean }) {
  return <span className={styles.arrow}><Icon name={back ? 'chevronLeft' : 'chevronRight'} size="sm" tone="inherit" /></span>;
}

export function Shortcut({ children }: { children: string }) {
  return <kbd className={styles.shortcut} aria-hidden="true">{children}</kbd>;
}
