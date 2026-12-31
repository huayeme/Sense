import type { ReactNode } from 'react';
import { smallAttributes } from '../styles/typography.ts';

export interface SmallProps {
  children: ReactNode;
}

export function Small({ children }: SmallProps) {
  return <small {...smallAttributes}>{children}</small>;
}
