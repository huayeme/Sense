import { Field } from '@base-ui/react/field';
import type { Ref } from 'react';
import { textareaParts } from '../styles/textarea.ts';
import { FormField, type FieldProps, type FieldValue } from './form-field.tsx';

export type TextareaProps = FieldProps & FieldValue<string> & {
  maxLength?: number;
  ref?: Ref<HTMLTextAreaElement>;
};

export function Textarea(props: TextareaProps) {
  const { id, value, defaultValue, onValueChange, placeholder, required, readOnly, maxLength, ref } = props;
  return (
    <FormField field={props}>
      <Field.Control
        {...textareaParts.control}
        render={<textarea ref={ref} />}
        id={id}
        aria-label={props['aria-label']}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        required={required}
        readOnly={readOnly}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    </FormField>
  );
}
