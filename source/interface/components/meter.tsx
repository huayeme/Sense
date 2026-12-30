import { Meter as BaseMeter } from '@base-ui/react/meter';
import { meterParts } from '../styles/range.ts';
import { rangeAttributes, type RangeProps } from './range.ts';

export type MeterProps = RangeProps & {
  value: number;
  'aria-valuetext'?: string;
};

export function Meter(props: MeterProps) {
  const { value, label, 'aria-valuetext': valueText } = props;
  if (!Number.isFinite(value)) throw new RangeError('Meter requires a finite value');
  return (
    <BaseMeter.Root
      {...meterParts.root}
      {...rangeAttributes(props)}
      value={value}
      {...(valueText ? { 'aria-valuetext': valueText } : {})}
    >
      {label && <BaseMeter.Label {...meterParts.label}>{label}</BaseMeter.Label>}
      <BaseMeter.Value {...meterParts.value} />
      <BaseMeter.Track {...meterParts.track}>
        <BaseMeter.Indicator {...meterParts.indicator} />
      </BaseMeter.Track>
    </BaseMeter.Root>
  );
}
