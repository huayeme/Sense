import type { ReactNode } from 'react';
import { sampleOutputAttributes } from '../styles/typography.ts';

export interface SampleOutputProps {
  children: ReactNode;
}

export function SampleOutput({ children }: SampleOutputProps) {
  return <samp {...sampleOutputAttributes}>{children}</samp>;
}
