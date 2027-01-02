import { Field } from '@base-ui/react/field';
import type { ComponentProps, Ref } from 'react';
import { textareaParts } from './styles/textarea.ts';
import { FormField, type FieldProps, type FieldValue } from './form-field.tsx';

export type TextareaProps = FieldProps & FieldValue<string> & Pick<ComponentProps<'textarea'>, 'onKeyDown' | 'onPaste' | 'onBlur' | 'enterKeyHint'> & {
  variant?: 'default' | 'message';
  maxLength?: number;
  ref?: Ref<HTMLTextAreaElement>;
};

export function Textarea(props: TextareaProps) {
  const { id, value, defaultValue, onValueChange, placeholder, required, readOnly, maxLength, ref } = props;
  return (
    <FormField field={props}>
      <Field.Control
        {...(props.variant === 'message' ? textareaParts.message : textareaParts.control)}
        render={<textarea ref={ref} enterKeyHint={props.enterKeyHint} rows={props.variant === 'message' ? 1 : undefined}
          data-variant={props.variant} onKeyDown={props.onKeyDown} onPaste={props.onPaste} onBlur={props.onBlur} />}
        id={id}
        aria-label={props['aria-label']}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        aria-required={required || undefined}
        readOnly={readOnly}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    </FormField>
  );
}
