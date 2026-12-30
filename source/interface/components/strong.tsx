import type { ReactNode } from 'react';
import { strongAttributes } from '../styles/typography.ts';

export interface StrongProps {
  children: ReactNode;
}

export function Strong({ children }: StrongProps) {
  return <strong {...strongAttributes}>{children}</strong>;
}
