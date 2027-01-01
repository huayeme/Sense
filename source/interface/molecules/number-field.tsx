import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import type { Ref } from 'react';
import { FieldBox, FieldButton, FieldControl } from '../atoms/field-control.tsx';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';
import { Icon } from '../atoms/icon.tsx';

export type NumberFieldProps = FieldProps & FieldValue<number | null, number> & {
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  locale?: string;
  decrementLabel: string;
  incrementLabel: string;
  onValueCommitted?: (value: number | null) => void;
  ref?: Ref<HTMLInputElement>;
};

export function NumberField(props: NumberFieldProps) {
  const { min, max, step = 1, precision, locale, value, defaultValue, onValueChange, onValueCommitted } = props;
  if (!Number.isFinite(step) || step <= 0) throw new RangeError('Step must be positive');
  if (min !== undefined && max !== undefined && min > max) throw new RangeError('Min must not exceed max');
  if (precision !== undefined && (!Number.isInteger(precision) || precision < 0 || precision > 100)) {
    throw new RangeError('Precision must be an integer between 0 and 100');
  }

  return (
    <FormField field={props}>
      <BaseNumberField.Root
        id={props.id}
        min={min}
        max={max}
        step={step}
        format={precision === undefined ? undefined : { maximumFractionDigits: precision }}
        locale={locale}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        onValueCommitted={onValueCommitted}
        readOnly={props.readOnly}
      >
        <BaseNumberField.Group render={<FieldBox variant="stepper" />}>
          <BaseNumberField.Decrement render={<FieldButton variant="step" />} aria-label={props.decrementLabel}>
            <Icon name="minus" size="sm" tone="inherit" />
          </BaseNumberField.Decrement>
          <BaseNumberField.Input
            render={<FieldControl variant="numeric" />}
            ref={props.ref}
            aria-label={props['aria-label']}
            aria-required={props.required || undefined}
            placeholder={props.placeholder}
          />
          <BaseNumberField.Increment render={<FieldButton variant="step" />} aria-label={props.incrementLabel}>
            <Icon name="plus" size="sm" tone="inherit" />
          </BaseNumberField.Increment>
        </BaseNumberField.Group>
      </BaseNumberField.Root>
    </FormField>
  );
}
