import type { ReactNode } from 'react';
import { emphasisAttributes } from '../styles/typography.ts';

export interface EmphasisProps {
  children: ReactNode;
}

export function Emphasis({ children }: EmphasisProps) {
  return <em {...emphasisAttributes}>{children}</em>;
}
