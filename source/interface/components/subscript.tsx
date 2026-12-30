import type { ReactNode } from 'react';
import { subscriptAttributes } from '../styles/typography.ts';

export interface SubscriptProps {
  children: ReactNode;
}

export function Subscript({ children }: SubscriptProps) {
  return <sub {...subscriptAttributes}>{children}</sub>;
}
