import { Field } from '@base-ui/react/field';
import type { ReactNode } from 'react';
import { inputParts } from './styles/input.ts';
import { Icon } from './icon.tsx';

export type FieldProps = {
  id?: string;
  name?: string;
  description?: string;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
);

export type FieldValue<Value, Initial = Value> = {
  onValueChange?: (value: Value) => void;
} & (
  | { value: Value; defaultValue?: never }
  | { value?: never; defaultValue?: Initial }
);

export function FormField({ field, children }: { field: FieldProps; children: ReactNode }) {
  const { name, label, description, disabled, error } = field;
  if (!(label ?? field['aria-label'])?.trim()) throw new TypeError('A label or aria-label is required');
  const message = error?.trim();

  return (
    <Field.Root {...inputParts.field} name={name} disabled={disabled} invalid={!!message}>
      {label && <Field.Label {...inputParts.label}>{label}</Field.Label>}
      {children}
      {description && <Field.Description {...inputParts.description}>{description}</Field.Description>}
      {message && (
        <Field.Error
          {...inputParts.error}
          role="alert"
          match
          render={props => (
            <div {...props}>
              <Icon name="alertCircle" size="sm" tone="inherit" />
              <div>{message}</div>
            </div>
          )}
        />
      )}
    </Field.Root>
  );
}
