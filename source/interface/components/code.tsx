import { codeAttributes } from '../styles/typography.ts';

export interface CodeProps {
  children: string;
}

export function Code({ children }: CodeProps) {
  return <code {...codeAttributes}>{children}</code>;
}
