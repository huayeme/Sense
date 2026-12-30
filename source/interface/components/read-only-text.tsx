import type { Ref } from 'react';
import { readOnlyTextAttributes } from '../styles/typography.ts';

export interface ReadOnlyTextProps {
  label?: string;
  children: string;
  ref?: Ref<HTMLDivElement>;
}

export function ReadOnlyText({ label, children, ref }: ReadOnlyTextProps) {
  const name = label?.trim();
  return (
    <div {...readOnlyTextAttributes} ref={ref} role={name ? 'region' : undefined} aria-label={name || undefined}>
      {children}
    </div>
  );
}
