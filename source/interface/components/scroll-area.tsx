import type { ReactNode, Ref } from 'react';
import { scrollAreaAttributes } from '../styles/scroll-area.ts';

export interface ScrollAreaProps {
  children: ReactNode;
  'aria-label': string;
  ref?: Ref<HTMLDivElement>;
}

export function ScrollArea({ children, 'aria-label': label, ref }: ScrollAreaProps) {
  return (
    <div {...scrollAreaAttributes} ref={ref} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
