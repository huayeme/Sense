import styles from './typography.module.css';

export type TextVariant = 'body' | 'label' | 'secondary' | 'caption';
export type HeadingVariant = 'display' | 'heading' | 'title' | 'subtitle';

export function textAttributes(variant: TextVariant) {
  return { className: styles.text, 'data-variant': variant };
}

export function headingAttributes(variant: HeadingVariant) {
  return { className: styles.heading, 'data-variant': variant };
}

export const codeAttributes = { className: styles.code };
export const markAttributes = { className: styles.mark };
export const timeAttributes = { className: styles.time };
export const readOnlyTextAttributes = { className: styles.readOnlyText };

export type StatusTone = 'neutral' | 'success' | 'warning' | 'error';

export function statusAttributes(tone: StatusTone) {
  return { className: styles.status, 'data-tone': tone };
}

export const preAttributes = { className: styles.pre };
export const blockquoteAttributes = { className: styles.blockquote };
export const emphasisAttributes = { className: styles.emphasis };
export const strongAttributes = { className: styles.strong };
export const strikethroughAttributes = { className: styles.strikethrough };
export const superscriptAttributes = { className: styles.superscript };
export const subscriptAttributes = { className: styles.subscript };
export const inlineQuoteAttributes = { className: styles.inlineQuote };
export const abbreviationAttributes = { className: styles.abbreviation };
export const bidiIsolateAttributes = { className: styles.bidiIsolate };
