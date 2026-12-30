import { Slider as BaseSlider } from '@base-ui/react/slider';
import type { Ref } from 'react';
import { sliderParts } from '../styles/range.ts';
import type { FieldValue } from './form-field.tsx';
import { rangeAttributes, type RangeProps } from './range.ts';

export type SliderProps = RangeProps & FieldValue<number> & {
  name?: string;
  disabled?: boolean;
  step?: number;
  largeStep?: number;
  onValueCommitted?: (value: number) => void;
  ref?: Ref<HTMLInputElement>;
};

export function Slider(props: SliderProps) {
  const { name, label, disabled, step = 1, largeStep, value, defaultValue, onValueChange, onValueCommitted, ref } = props;
  if (!Number.isFinite(step) || step <= 0 || (largeStep !== undefined && (!Number.isFinite(largeStep) || largeStep <= 0))) {
    throw new RangeError('Slider steps must be positive finite numbers');
  }
  if (!Number.isFinite(value ?? defaultValue ?? props.min ?? 0)) throw new RangeError('Slider requires a finite value');

  return (
    <BaseSlider.Root<number>
      {...sliderParts.root}
      {...rangeAttributes(props)}
      name={name}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      step={step}
      largeStep={largeStep}
      thumbAlignment="edge-client-only"
      onValueChange={onValueChange}
      onValueCommitted={onValueCommitted}
    >
      {label && <BaseSlider.Label {...sliderParts.label}>{label}</BaseSlider.Label>}
      <BaseSlider.Value {...sliderParts.value} />
      <BaseSlider.Control {...sliderParts.control}>
        <BaseSlider.Track {...sliderParts.track}>
          <BaseSlider.Indicator {...sliderParts.indicator} />
        </BaseSlider.Track>
        <BaseSlider.Thumb {...sliderParts.thumb} inputRef={ref} aria-label={props['aria-label']} />
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}
