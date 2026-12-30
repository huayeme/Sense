import type { ReactNode } from 'react';
import { markAttributes } from '../styles/typography.ts';

export interface MarkProps {
  children: ReactNode;
}

export function Mark({ children }: MarkProps) {
  return <mark {...markAttributes}>{children}</mark>;
}
