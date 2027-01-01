import { Field } from '@base-ui/react/field';
import type { Ref } from 'react';
import { inputParts } from './styles/input.ts';
import { FormField, type FieldProps } from './form-field.tsx';

export type FileInputProps = FieldProps & {
  readOnly?: never;
  placeholder?: never;
  accept?: string;
  multiple?: boolean;
  onValueChange?: (files: File[]) => void;
  ref?: Ref<HTMLInputElement>;
};

export function FileInput(props: FileInputProps) {
  const { id, ref, accept, multiple, required, onValueChange } = props;
  return (
    <FormField field={props}>
      <Field.Control
        {...inputParts.file}
        type="file"
        id={id}
        ref={ref}
        aria-label={props['aria-label']}
        accept={accept}
        multiple={multiple}
        aria-required={required || undefined}
        onChange={event => onValueChange?.(Array.from(event.currentTarget.files ?? []))}
      />
    </FormField>
  );
}
