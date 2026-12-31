import type { ReactNode } from 'react';
import { citeAttributes } from '../styles/typography.ts';

export interface CiteProps {
  children: ReactNode;
}

export function Cite({ children }: CiteProps) {
  return <cite {...citeAttributes}>{children}</cite>;
}
