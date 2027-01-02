import { preAttributes } from './styles/typography.ts';

export interface PreProps {
  children: string;
}

export function Pre({ children }: PreProps) {
  // Eleven hard breaks alone fill the maximum activity panel, even before
  // wrapping. Stop counting as soon as the panel is known to overflow.
  const long = children.split('\n', 12).length === 12;
  return <pre {...preAttributes} data-long={long || undefined}>{children}</pre>;
}
