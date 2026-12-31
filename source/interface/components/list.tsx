import type { ReactNode } from 'react';
import { listAttributes } from '../styles/typography.ts';

export interface UnorderedListProps {
  children: ReactNode;
}

export interface OrderedListProps extends UnorderedListProps {
  start?: number;
}

export function OrderedList({ children, start }: OrderedListProps) {
  return <ol {...listAttributes} start={start}>{children}</ol>;
}

export function UnorderedList({ children }: UnorderedListProps) {
  return <ul {...listAttributes}>{children}</ul>;
}
