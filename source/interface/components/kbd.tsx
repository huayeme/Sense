import { kbdAttributes } from '../styles/kbd.ts';

export interface KbdProps {
  children: string;
  'aria-label'?: string;
}

export function Kbd({ children, 'aria-label': label }: KbdProps) {
  if (!children.trim()) throw new TypeError('Kbd requires a key name');
  return <kbd {...kbdAttributes} aria-label={label}>{children}</kbd>;
}
