import type { ReactNode } from 'react';
import { typeAttributes, type HeadingVariant } from './typography.ts';
import './typography.css';

export type { HeadingVariant };

export interface HeadingProps {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  variant?: HeadingVariant;
  truncate?: boolean;
  id?: string;
  children: ReactNode;
}

export function Heading({ level, variant, truncate, id, children }: HeadingProps) {
  const Tag = `h${level}` as const;
  const role = variant ?? (level === 1 ? 'heading' : level === 2 ? 'title' : 'subtitle');
  return (
    <Tag
      {...typeAttributes(role)}
      data-truncate={truncate || undefined}
      id={id}
      onMouseEnter={truncate ? event => {
        const el = event.currentTarget;
        if (el.scrollWidth > el.clientWidth) el.title = el.textContent ?? '';
        else el.removeAttribute('title');
      } : undefined}
    >{children}</Tag>
  );
}
