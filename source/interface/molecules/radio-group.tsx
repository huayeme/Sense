import { Radio } from '../atoms/radio.tsx';
import { RadioGroupFrame, type RadioGroupSettings, type RadioOption } from './radio-group-frame.tsx';

export type { RadioOption };

export type RadioGroupProps<Value extends string = string> = RadioGroupSettings<Value> & {
  options: readonly RadioOption<Value>[];
};

export function RadioGroup<Value extends string>(props: RadioGroupProps<Value>) {
  return (
    <RadioGroupFrame field={props}>
      {props.options.map(option => <Radio key={option.value} {...option} />)}
    </RadioGroupFrame>
  );
}
