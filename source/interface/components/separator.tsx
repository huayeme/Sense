import { Separator as BaseSeparator } from '@base-ui/react/separator';
import { separatorAttributes } from '../styles/separator.ts';

export interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  decorative?: boolean;
}

export function Separator({ orientation = 'horizontal', decorative = false }: SeparatorProps) {
  return <BaseSeparator {...separatorAttributes} orientation={orientation} aria-hidden={decorative || undefined} />;
}
