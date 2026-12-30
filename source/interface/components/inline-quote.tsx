import type { ReactNode } from 'react';
import { inlineQuoteAttributes } from '../styles/typography.ts';

export interface InlineQuoteProps {
  children: ReactNode;
  cite?: string;
  lang?: string;
}

export function InlineQuote({ children, cite, lang }: InlineQuoteProps) {
  return <q {...inlineQuoteAttributes} cite={cite} lang={lang}>{children}</q>;
}
