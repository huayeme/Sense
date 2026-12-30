import { badgeAttributes, type BadgeTone } from '../styles/badge.ts';

export type { BadgeTone };

export interface BadgeProps {
  children: string | number;
  tone?: BadgeTone;
}

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return <span {...badgeAttributes(tone)}>{children}</span>;
}
