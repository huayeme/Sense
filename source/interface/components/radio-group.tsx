import { Radio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { useId, type ReactNode } from 'react';
import { radioParts } from '../styles/radio-group.ts';

export interface RadioOption<Value extends string = string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export type RadioGroupSettings<Value extends string> = {
  name?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  onValueChange?: (value: Value) => void;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
) & (
  | { value: Value | null; defaultValue?: never }
  | { value?: never; defaultValue?: Value }
);

export type RadioGroupProps<Value extends string = string> = RadioGroupSettings<Value> & {
  options: readonly RadioOption<Value>[];
};

export function RadioGroupFrame<Value extends string>({ field, segmented, children }: {
  field: RadioGroupSettings<Value>;
  segmented?: boolean;
  children: ReactNode;
}) {
  const { name, label, 'aria-label': accessibleName, required, disabled, readOnly, value, defaultValue, onValueChange } = field;
  const labelId = useId();
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('RadioGroup requires a label or aria-label');
  return (
    <div {...radioParts.field}>
      {label && <div id={labelId} {...radioParts.title}>{label}</div>}
      <BaseRadioGroup<Value | null>
        {...(segmented ? radioParts.segments : radioParts.group)}
        name={name}
        aria-label={accessibleName}
        aria-labelledby={label ? labelId : undefined}
        value={value}
        defaultValue={defaultValue}
        onValueChange={next => { if (next !== null) onValueChange?.(next); }}
        disabled={disabled}
        required={required}
        readOnly={readOnly}
      >
        {children}
      </BaseRadioGroup>
    </div>
  );
}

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
