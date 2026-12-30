import type { ReactNode } from 'react';
import { strikethroughAttributes } from '../styles/typography.ts';

export interface StrikethroughProps {
  children: ReactNode;
}

export function Strikethrough({ children }: StrikethroughProps) {
  return <s {...strikethroughAttributes}>{children}</s>;
}
