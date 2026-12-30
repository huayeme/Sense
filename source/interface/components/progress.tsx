import { Progress as BaseProgress } from '@base-ui/react/progress';
import { progressParts } from '../styles/range.ts';
import { rangeAttributes, type RangeProps } from './range.ts';

export type ProgressProps = RangeProps & {
  value: number | null;
  'aria-valuetext'?: string;
};

export function Progress(props: ProgressProps) {
  const { value, label, 'aria-valuetext': valueText } = props;
  if (value !== null && !Number.isFinite(value)) throw new RangeError('Progress requires a finite value or null');
  return (
    <BaseProgress.Root
      {...progressParts.root}
      {...rangeAttributes(props)}
      value={value}
      {...(valueText ? { 'aria-valuetext': valueText } : {})}
    >
      {label && <BaseProgress.Label {...progressParts.label}>{label}</BaseProgress.Label>}
      {value !== null && <BaseProgress.Value {...progressParts.value} />}
      <BaseProgress.Track {...progressParts.track}>
        <BaseProgress.Indicator {...progressParts.indicator} />
      </BaseProgress.Track>
    </BaseProgress.Root>
  );
}
