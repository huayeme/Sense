import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { useId, type ReactNode } from 'react';
import { ChoiceSet, ChoiceTitle } from '../atoms/radio.tsx';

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

export function RadioGroupFrame<Value extends string>({ field, segmented, children }: {
  field: RadioGroupSettings<Value>;
  segmented?: boolean;
  children: ReactNode;
}) {
  const { name, label, 'aria-label': accessibleName, required, disabled, readOnly, value, defaultValue, onValueChange } = field;
  const labelId = useId();
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('RadioGroup requires a label or aria-label');
  return (
    <ChoiceSet variant={segmented ? 'segmentedField' : 'group'}>
      {label && <ChoiceTitle id={labelId}>{label}</ChoiceTitle>}
      <BaseRadioGroup<Value | null>
        render={<ChoiceSet variant={segmented ? 'segments' : 'group'} />}
        name={name}
        aria-label={accessibleName}
        aria-labelledby={label ? labelId : undefined}
        value={value}
        defaultValue={defaultValue}
        onValueChange={next => { if (next !== null) onValueChange?.(next); }}
        disabled={disabled}
        aria-required={required || undefined}
        readOnly={readOnly}
      >
        {children}
      </BaseRadioGroup>
    </ChoiceSet>
  );
}
