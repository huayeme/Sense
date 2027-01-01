import type { ComponentProps } from 'react';
import { Icon } from './icon.tsx';
import { Spinner } from './spinner.tsx';
import styles from './styles/collapsible.module.css';

export type ActivityStatus = 'running' | 'done' | 'failed' | 'stopped';

export function DisclosureList({ card, status, ...props }: ComponentProps<'div'> & { card?: boolean; status?: ActivityStatus }) {
  return <div {...props} data-status={status} className={card ? styles.card : styles.root} />;
}

export function DisclosureItem(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.item} />;
}

export function DisclosureHeading(props: ComponentProps<'h3'>) {
  return <h3 {...props} className={styles.header} />;
}

export function DisclosureButton({
  card, badge, meta, status, children, ...props
}: ComponentProps<'button'> & { card?: boolean; badge?: string; meta?: string; status?: ActivityStatus }) {
  if (card) {
    return (
      <button type="button" {...props} className={styles.cardTrigger}>
        <span className={styles.arrow}><Icon name="chevronRight" size="xs" tone="inherit" /></span>
        {badge ? <span className={styles.badge} onMouseEnter={event => {
          const el = event.currentTarget;
          if (el.scrollWidth > el.clientWidth) el.title = el.textContent ?? '';
          else el.removeAttribute('title');
        }}>{badge}</span> : <span>{children}</span>}
        {meta && (
          <span className={styles.meta}>
            {status === 'running' && <Spinner size="sm" decorative />}
            <span>{meta}</span>
          </span>
        )}
      </button>
    );
  }
  return (
    <button type="button" {...props} className={styles.trigger}>
      <span>{children}</span>
      <span className={styles.arrow}><Icon name="chevronDown" size="sm" tone="inherit" /></span>
    </button>
  );
}

export function DisclosurePanel({ grouped, card, children, ...props }: ComponentProps<'div'> & { grouped?: boolean; card?: boolean }) {
  return (
    <div {...props} className={grouped ? styles.grouped : styles.panel}>
      <div className={card ? styles.cardContent : styles.content}>{children}</div>
    </div>
  );
}
