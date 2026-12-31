import type { FocusEvent, ReactNode, Ref } from 'react';
import { scrollAreaParts } from './styles/scroll-area.ts';

export interface ScrollAreaProps {
  children: ReactNode;
  'aria-label': string;
  ref?: Ref<HTMLDivElement>;
}

const revealOptions = { block: 'nearest', inline: 'nearest', container: 'nearest' } as const;

function revealFocus({ currentTarget, target }: FocusEvent<HTMLDivElement>) {
  if (target === currentTarget || !currentTarget.contains(target) || !target.matches(':focus-visible')) return;
  target.scrollIntoView(revealOptions);
}

export function ScrollArea({ children, 'aria-label': label, ref }: ScrollAreaProps) {
  return (
    <div {...scrollAreaParts.frame}>
      <div {...scrollAreaParts.viewport} ref={ref} role="region" aria-label={label} tabIndex={0} onFocus={revealFocus}>
        {children}
      </div>
    </div>
  );
}
