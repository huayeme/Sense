import { statusAttributes, type StatusTone } from '../styles/typography.ts';
import { Icon } from './icon.tsx';

export type { StatusTone };

export interface StatusProps {
  children: string;
  tone?: StatusTone;
}

const icons = { success: 'checkCircle', warning: 'alert', error: 'alertCircle' } as const;

export function Status({ children, tone = 'neutral' }: StatusProps) {
  return (
    <div {...statusAttributes(tone)} role={tone === 'error' ? 'alert' : 'status'} aria-atomic="true">
      {children && tone !== 'neutral' && <Icon name={icons[tone]} size="sm" tone="inherit" />}
      {children && <span>{children}</span>}
    </div>
  );
}
