import { Input as BaseInput } from '@base-ui/react/input';
import type { ComponentProps, MouseEventHandler, Ref } from 'react';
import { FieldAction, FieldBox, FieldControl, FieldIcon } from './field-control.tsx';
import { FormField, type FieldProps, type FieldValue } from './form-field.tsx';
import type { IconName } from './icon.tsx';
import { Spinner } from './spinner.tsx';
import { syncOverflowTitle } from './overflow-title.ts';

export type InputProps = FieldProps & FieldValue<string> & Pick<ComponentProps<'input'>,
  'autoComplete' | 'inputMode' | 'maxLength' | 'onFocus' | 'onBlur' | 'onKeyDown'
> & {
  align?: 'start' | 'end';
  size?: 'md';
  suffix?: string;
  loading?: boolean;
  type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url';
  icon?: IconName;
  startIcon?: IconName;
  endIcon?: IconName;
  ref?: Ref<HTMLInputElement>;
} & (
  | { onEndClick: MouseEventHandler<HTMLButtonElement>; endLabel: string; endBusy?: boolean }
  | { onEndClick?: never; endLabel?: never; endBusy?: never }
);

export function Input(props: InputProps) {
  const {
    id, size, suffix, startIcon = props.icon, endIcon, endLabel, endBusy, onEndClick, type = 'text', value, defaultValue,
    onValueChange, placeholder, autoComplete, inputMode, required, disabled, readOnly, maxLength,
    onFocus, onBlur, onKeyDown, ref, loading,
  } = props;
  const endSlot = loading ? <Spinner size="sm" decorative /> : endIcon && (onEndClick
    ? <FieldAction icon={endIcon} aria-label={endLabel} aria-busy={endBusy || undefined} aria-disabled={endBusy || undefined}
        disabled={disabled} onClick={endBusy ? undefined : onEndClick} />
    : <FieldIcon icon={endIcon} />);

  return (
    <FormField field={props}>
      <FieldBox size={size} suffix={suffix} startIcon={startIcon} endSlot={endSlot}>
        <BaseInput
          render={<FieldControl />}
          id={id}
          ref={ref}
          aria-label={props['aria-label']}
          aria-busy={loading || undefined}
          type={type}
          value={value}
          defaultValue={defaultValue}
          onValueChange={onValueChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          data-align={props.align}
          aria-required={required || undefined}
          readOnly={readOnly}
          maxLength={maxLength}
          onFocus={readOnly ? event => {
            syncOverflowTitle(event.currentTarget, event.currentTarget.value);
            onFocus?.(event);
          } : onFocus}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onMouseEnter={readOnly ? event => syncOverflowTitle(event.currentTarget, event.currentTarget.value) : undefined}
        />
      </FieldBox>
    </FormField>
  );
}
