import type { ReactNode } from 'react';
import { textAttributes, type TextVariant } from '../styles/typography.ts';

export type { TextVariant };

export interface TextProps {
  as?: 'span' | 'p';
  variant?: TextVariant;
  children: ReactNode;
}

export function Text({ as: Tag = 'span', variant = 'body', children }: TextProps) {
  return <Tag {...textAttributes(variant)}>{children}</Tag>;
}
