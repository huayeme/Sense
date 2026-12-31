import { Radio } from '@base-ui/react/radio';
import { radioParts } from './styles/radio-group.ts';
import { Icon, type IconName } from '../atoms/icon.tsx';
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
      {options.map(({ value, label, disabled, icon }) => (
        <Radio.Root {...radioParts.segment} key={value} value={value} disabled={disabled}>
          {icon && <Icon name={icon} size="sm" tone="inherit" />}
          <span>{label}</span>
        </Radio.Root>
      ))}
    </RadioGroupFrame>
  );
}
