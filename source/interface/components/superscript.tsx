import type { ReactNode } from 'react';
import { superscriptAttributes } from '../styles/typography.ts';

export interface SuperscriptProps {
  children: ReactNode;
}

export function Superscript({ children }: SuperscriptProps) {
  return <sup {...superscriptAttributes}>{children}</sup>;
}
