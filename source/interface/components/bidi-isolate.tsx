import type { ReactNode } from 'react';
import { bidiIsolateAttributes } from '../styles/typography.ts';

export interface BidiIsolateProps {
  children: ReactNode;
  dir?: 'auto' | 'ltr' | 'rtl';
}

export function BidiIsolate({ children, dir = 'auto' }: BidiIsolateProps) {
  return <bdi {...bidiIsolateAttributes} dir={dir}>{children}</bdi>;
}
