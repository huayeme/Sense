import { Segment } from '../atoms/radio.tsx';
import type { IconName } from '../atoms/icon.tsx';
import { RadioGroupFrame, type RadioGroupSettings, type RadioOption } from './radio-group-frame.tsx';

export type SegmentedOption<Value extends string = string> = RadioOption<Value> & { icon?: IconName };

export type SegmentedControlProps<Value extends string = string> = RadioGroupSettings<Value> & {
  options: readonly SegmentedOption<Value>[];
};

export function SegmentedControl<Value extends string>(props: SegmentedControlProps<Value>) {
  const { options } = props;
  const keys = new Set(options.map(option => option.value));
  if (!options.length || keys.size !== options.length || options.some(option => !option.value.trim() || !option.label.trim())) {
    throw new TypeError('SegmentedControl requires labeled options with unique non-empty values');
  }
  return (
    <RadioGroupFrame field={props} segmented>
      {options.map(option => <Segment key={option.value} {...option} />)}
    </RadioGroupFrame>
  );
}
