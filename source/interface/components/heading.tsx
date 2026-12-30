import type { ReactNode } from 'react';
import { headingAttributes, type HeadingVariant } from '../styles/typography.ts';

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
  return <Tag {...headingAttributes(role)} id={id}>{children}</Tag>;
}
