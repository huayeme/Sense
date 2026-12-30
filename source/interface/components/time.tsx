import { timeAttributes } from '../styles/typography.ts';

export interface TimeProps {
  dateTime: string | Date;
  children: string;
}

export function Time({ dateTime, children }: TimeProps) {
  const value = typeof dateTime === 'string' ? dateTime.trim() : dateTime.toISOString();
  if (!value || !children.trim()) throw new TypeError('Time requires a datetime and visible text');
  return <time {...timeAttributes} dateTime={value}>{children}</time>;
}
