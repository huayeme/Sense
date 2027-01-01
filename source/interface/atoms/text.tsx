import type { ReactNode } from 'react';
import { typeAttributes, type TextVariant } from './typography.ts';
import './typography.css';

export type { TextVariant };

export interface TextProps {
  as?: 'span' | 'p';
  variant?: TextVariant;
  truncate?: boolean;
  preserve?: boolean;
  children: ReactNode;
}

export function Text({ as: Tag = 'span', variant = 'body', truncate, preserve, children }: TextProps) {
  return <Tag {...typeAttributes(variant)} data-preserve={preserve || undefined} data-truncate={truncate || undefined}
    title={truncate && typeof children === 'string' ? children : undefined}>{children}</Tag>;
}
