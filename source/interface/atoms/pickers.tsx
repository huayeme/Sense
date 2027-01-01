import { Field } from '@base-ui/react/field';
import type { Ref } from 'react';
import { inputParts } from './styles/input.ts';
import { FormField, type FieldProps, type FieldValue } from './form-field.tsx';

type PickerProps = FieldProps & FieldValue<string> & {
  placeholder?: never;
  ref?: Ref<HTMLInputElement>;
};

export type DatePickerProps = PickerProps & {
  min?: string;
  max?: string;
  step?: number;
};

export type TimePickerProps = DatePickerProps;
export type ColorPickerProps = PickerProps & { readOnly?: never; required?: never };

function Picker(props: DatePickerProps & { type: 'date' | 'time' | 'color' }) {
  const { type, id, ref, value, defaultValue, onValueChange, min, max, step, required, readOnly } = props;
  return (
    <FormField field={props}>
      <Field.Control
        {...inputParts.picker}
        type={type}
        id={id}
        ref={ref}
        aria-label={props['aria-label']}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        min={min}
        max={max}
        step={step}
        aria-required={required || undefined}
        readOnly={readOnly}
      />
    </FormField>
  );
}

export function DatePicker(props: DatePickerProps) {
  return <Picker {...props} type="date" />;
}

export function TimePicker(props: TimePickerProps) {
  return <Picker {...props} type="time" />;
}

export function ColorPicker(props: ColorPickerProps) {
  return <Picker {...props} type="color" />;
}
