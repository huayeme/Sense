import { spinnerAttributes, type SpinnerSize } from './icon-shape.ts';
import './icons.css';

export type { SpinnerSize };

export type SpinnerProps = { size?: SpinnerSize } & (
  | { decorative: true; 'aria-label'?: never }
  | { decorative?: false; 'aria-label': string }
);

export function Spinner({ size = 'md', decorative, 'aria-label': label }: SpinnerProps) {
  if (!decorative && !label?.trim()) throw new TypeError('Spinner requires an accessible name');
  return (
    <span
      {...spinnerAttributes(size)}
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    />
  );
}
