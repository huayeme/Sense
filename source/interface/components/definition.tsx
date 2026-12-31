import type { ReactNode } from 'react';
import { definitionAttributes } from '../styles/typography.ts';

export interface DefinitionProps {
  children: ReactNode;
  id?: string;
  title?: string;
}

export function Definition({ children, id, title }: DefinitionProps) {
  return <dfn {...definitionAttributes} id={id} title={title}>{children}</dfn>;
}
