import type { ReactNode } from 'react';
import { blockquoteAttributes } from '../styles/typography.ts';

export interface BlockquoteProps {
  children: ReactNode;
}

export function Blockquote({ children }: BlockquoteProps) {
  return <blockquote {...blockquoteAttributes}>{children}</blockquote>;
}
