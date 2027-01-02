import { PasswordFieldPreview as BasePassword } from '@base-ui/react/password-field';
import type { ComponentProps, Ref } from 'react';
import { FieldAction, FieldBox, FieldControl } from '../atoms/field-control.tsx';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';

export type PasswordFieldProps = FieldProps & FieldValue<string> & {
  toggleLabel: string;
  size?: 'md';
  autoComplete?: ComponentProps<'input'>['autoComplete'];
  maxLength?: number;
  ref?: Ref<HTMLInputElement>;
};

export function PasswordField(props: PasswordFieldProps) {
  const { id, size, value, defaultValue, onValueChange, toggleLabel, autoComplete, maxLength, ref } = props;
  if (!toggleLabel.trim()) throw new TypeError('PasswordField requires a toggle label');
  const toggle = (
    <BasePassword.Toggle
      disabled={props.readOnly || props.disabled}
      aria-label={toggleLabel}
      render={(button, state) => <FieldAction {...button} icon={state.revealed ? 'eyeOff' : 'eye'} />}
    />
  );
  return (
    <FormField field={props}>
      <BasePassword.Root id={id}>
        <BasePassword.Group render={<FieldBox size={size} endSlot={toggle} />}>
          <BasePassword.Input
            render={<FieldControl />}
            ref={ref}
            aria-label={props['aria-label']}
            value={value}
            defaultValue={defaultValue}
            onValueChange={onValueChange}
            placeholder={props.placeholder}
            autoComplete={autoComplete}
            maxLength={maxLength}
            readOnly={props.readOnly}
            aria-required={props.required || undefined}
          />
        </BasePassword.Group>
      </BasePassword.Root>
    </FormField>
  );
}
