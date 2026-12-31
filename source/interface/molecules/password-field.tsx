import { PasswordFieldPreview as BasePassword } from '@base-ui/react/password-field';
import type { ComponentProps, Ref } from 'react';
import { buttonAttributes } from '../atoms/styles/button.ts';
import { fieldActionParts } from './styles/field-actions.ts';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';
import { Icon } from '../atoms/icon.tsx';

export type PasswordFieldProps = FieldProps & FieldValue<string> & {
  toggleLabel: string;
  autoComplete?: ComponentProps<'input'>['autoComplete'];
  maxLength?: number;
  ref?: Ref<HTMLInputElement>;
};

export function PasswordField(props: PasswordFieldProps) {
  const { id, value, defaultValue, onValueChange, toggleLabel, autoComplete, maxLength, ref } = props;
  if (!toggleLabel.trim()) throw new TypeError('PasswordField requires a toggle label');
  return (
    <FormField field={props}>
      <BasePassword.Root id={id}>
        <BasePassword.Group {...fieldActionParts.control}>
          <BasePassword.Input
            {...fieldActionParts.withAction}
            ref={ref}
            aria-label={props['aria-label']}
            value={value}
            defaultValue={defaultValue}
            onValueChange={onValueChange}
            placeholder={props.placeholder}
            autoComplete={autoComplete}
            maxLength={maxLength}
            readOnly={props.readOnly}
            required={props.required}
          />
          <span {...fieldActionParts.action}>
            <BasePassword.Toggle {...buttonAttributes('ghost', true, false)} aria-label={toggleLabel}>
              <BasePassword.ToggleIndicator match="off"><Icon name="eye" tone="inherit" /></BasePassword.ToggleIndicator>
              <BasePassword.ToggleIndicator match="on"><Icon name="eyeOff" tone="inherit" /></BasePassword.ToggleIndicator>
            </BasePassword.Toggle>
          </span>
        </BasePassword.Group>
      </BasePassword.Root>
    </FormField>
  );
}
