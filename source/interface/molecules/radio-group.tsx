import { Radio } from '@base-ui/react/radio';
import { radioParts } from './styles/radio-group.ts';
import { RadioGroupFrame, type RadioGroupSettings, type RadioOption } from './radio-group-frame.tsx';

export type { RadioOption };

export type RadioGroupProps<Value extends string = string> = RadioGroupSettings<Value> & {
  options: readonly RadioOption<Value>[];
};

export function RadioGroup<Value extends string>(props: RadioGroupProps<Value>) {
  return (
    <RadioGroupFrame field={props}>
      {props.options.map(option => (
        <label key={option.value} {...radioParts.label}>
          <Radio.Root {...radioParts.root} value={option.value} disabled={option.disabled}>
            <Radio.Indicator {...radioParts.indicator} />
          </Radio.Root>
          <span>{option.label}</span>
        </label>
      ))}
    </RadioGroupFrame>
  );
}
