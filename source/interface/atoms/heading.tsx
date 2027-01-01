import type { ReactNode } from 'react';
import { typeAttributes, type HeadingVariant } from './typography.ts';
import './typography.css';

export type { HeadingVariant };

export interface HeadingProps {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  variant?: HeadingVariant;
  id?: string;
  children: ReactNode;
}

export function Heading({ level, variant, id, children }: HeadingProps) {
  const Tag = `h${level}` as const;
  const role = variant ?? (level === 1 ? 'heading' : level === 2 ? 'title' : 'subtitle');
  return <Tag {...typeAttributes(role)} id={id}>{children}</Tag>;
}
