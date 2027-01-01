import type { ReactNode } from 'react';
import { syncOverflowTitle } from './overflow-title.ts';
import { typeAttributes, type TextVariant } from './typography.ts';
import './typography.css';

export type { TextVariant };

export interface TextProps {
  as?: 'span' | 'p';
  variant?: TextVariant;
  truncate?: boolean;
  nowrap?: boolean;
  preserve?: boolean;
  children: ReactNode;
}

export function Text({ as: Tag = 'span', variant = 'body', truncate, nowrap, preserve, children }: TextProps) {
  return (
    <Tag
      {...typeAttributes(variant)}
      data-preserve={preserve || undefined}
      data-truncate={truncate || undefined}
      data-nowrap={nowrap || undefined}
      onMouseEnter={truncate ? event => syncOverflowTitle(event.currentTarget) : undefined}
    >{children}</Tag>
  );
}
