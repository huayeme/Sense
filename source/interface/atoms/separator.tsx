import { Separator as BaseSeparator } from '@base-ui/react/separator';
import { separatorAttributes } from './styles/separator.ts';

export interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  decorative?: boolean;
  inset?: boolean;
}

export function Separator({ orientation = 'horizontal', decorative = false, inset = false }: SeparatorProps) {
  return <BaseSeparator {...separatorAttributes} orientation={orientation} data-inset={inset || undefined} aria-hidden={decorative || undefined} />;
}
