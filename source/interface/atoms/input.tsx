import { Field } from '@base-ui/react/field';
import { Input as BaseInput } from '@base-ui/react/input';
import type { ComponentProps, Ref } from 'react';
import { FieldBox, FieldControl, FieldIcon } from './field-control.tsx';
import { inputParts } from './styles/input.ts';
import { Icon, type IconName } from './icon.tsx';

export type InputProps = Pick<ComponentProps<'input'>,
  'id' | 'name' | 'placeholder' | 'autoComplete' | 'inputMode' | 'required' | 'disabled' |
  'readOnly' | 'maxLength' | 'onFocus' | 'onBlur'
> & {
  type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url';
  icon?: IconName;
  description?: string;
  error?: string;
  onValueChange?: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
) & (
  | { value: string; defaultValue?: never }
  | { value?: never; defaultValue?: string }
);

export function Input({
  id, name, label, 'aria-label': accessibleName, description, error, icon, type = 'text',
  value, defaultValue, onValueChange, placeholder, autoComplete, inputMode, required,
  disabled, readOnly, maxLength, onFocus, onBlur, ref,
}: InputProps) {
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('Input requires a label or aria-label');
  const message = error?.trim();

  return (
    <Field.Root {...inputParts.field} name={name} disabled={disabled} invalid={!!message}>
      {label && <Field.Label {...inputParts.label}>{label}</Field.Label>}
      <FieldBox>
        {icon && <FieldIcon><Icon name={icon} tone="inherit" /></FieldIcon>}
        <BaseInput
          render={<FieldControl />}
          id={id}
          ref={ref}
          aria-label={accessibleName}
          type={type}
          value={value}
          defaultValue={defaultValue}
          onValueChange={onValueChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          required={required}
          readOnly={readOnly}
          maxLength={maxLength}
          onFocus={onFocus}
          onBlur={onBlur}
        />
      </FieldBox>
      {description && <Field.Description {...inputParts.description}>{description}</Field.Description>}
      <Field.Error
        {...inputParts.error}
        role="alert"
        match={message ? true : undefined}
        render={({ children, ...props }) => (
          <div {...props}>
            <Icon name="alertCircle" size="sm" tone="inherit" />
            <div>{message || children}</div>
          </div>
        )}
      />
    </Field.Root>
  );
}
