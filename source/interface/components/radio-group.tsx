import { Radio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { useId } from 'react';
import { radioParts } from '../styles/radio-group.ts';

export interface RadioOption<Value extends string = string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export type RadioGroupProps<Value extends string = string> = {
  name?: string;
  options: readonly RadioOption<Value>[];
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

export function RadioGroup<Value extends string>({
  name, label, 'aria-label': accessibleName, options, required, disabled, readOnly, value, defaultValue, onValueChange,
}: RadioGroupProps<Value>) {
  const labelId = useId();
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('RadioGroup requires a label or aria-label');
  return (
    <div {...radioParts.field}>
      {label && <div id={labelId} {...radioParts.title}>{label}</div>}
      <BaseRadioGroup<Value | null>
        {...radioParts.group}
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
        {options.map(option => (
          <label key={option.value} {...radioParts.label}>
            <Radio.Root {...radioParts.root} value={option.value} disabled={option.disabled}>
              <Radio.Indicator {...radioParts.indicator} />
            </Radio.Root>
            <span>{option.label}</span>
          </label>
        ))}
      </BaseRadioGroup>
    </div>
  );
}
