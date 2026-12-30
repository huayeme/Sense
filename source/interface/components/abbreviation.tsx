import { abbreviationAttributes } from '../styles/typography.ts';

export interface AbbreviationProps {
  children: string;
  title: string;
}

export function Abbreviation({ children, title }: AbbreviationProps) {
  if (!children.trim() || !title.trim()) throw new TypeError('Abbreviation requires text and its expansion');
  return <abbr {...abbreviationAttributes} title={title}>{children}</abbr>;
}
