export type RangeProps = {
  min?: number;
  max?: number;
  locale?: string;
  format?: Intl.NumberFormatOptions;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
);

export function rangeAttributes({ min = 0, max = 100, locale, format, label, 'aria-label': accessibleName }: RangeProps) {
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('A label or aria-label is required');
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    throw new RangeError('The range requires finite bounds with min below max');
  }
  return { min, max, locale, format, 'aria-label': accessibleName };
}
