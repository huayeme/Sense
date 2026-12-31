import type { ReactNode } from 'react';
import { variableAttributes } from '../styles/typography.ts';

export interface VariableProps {
  children: ReactNode;
}

export function Variable({ children }: VariableProps) {
  return <var {...variableAttributes}>{children}</var>;
}
