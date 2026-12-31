import { Mark } from '../atoms/mark.tsx';

export interface KeywordHighlightProps {
  text: string;
  query: string;
}

export function KeywordHighlight({ text, query }: KeywordHighlightProps) {
  const terms = query.split(/\s+/).filter(Boolean);
  if (!terms.length) return text;
  const pattern = terms.sort((a, b) => b.length - a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const parts = text.split(new RegExp(`(${pattern})`, 'giu'));
  return parts.map((part, index) => index % 2 ? <Mark key={index}>{part}</Mark> : part);
}
