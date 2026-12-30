import { preAttributes } from '../styles/typography.ts';

export interface PreProps {
  children: string;
}

export function Pre({ children }: PreProps) {
  return <pre {...preAttributes}>{children}</pre>;
}
