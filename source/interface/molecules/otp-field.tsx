import { OTPField as BaseOtp } from '@base-ui/react/otp-field';
import { useId, type Ref } from 'react';
import { FieldBox, FieldControl } from '../atoms/field-control.tsx';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';

export type OtpFieldProps = FieldProps & FieldValue<string> & {
  placeholder?: never;
  length?: number;
  mask?: boolean;
  validationType?: BaseOtp.Root.ValidationType;
  onValueComplete?: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
};

export function OtpField(props: OtpFieldProps) {
  const { id, length = 6, mask, validationType, value, defaultValue, onValueChange, onValueComplete, ref } = props;
  const hiddenLabelId = useId();
  if (!Number.isSafeInteger(length) || length < 1) throw new RangeError('OtpField length must be a positive integer');
  const labelId = props.label ? undefined : hiddenLabelId;

  return (
    <FormField field={props}>
      {labelId && <span hidden id={labelId}>{props['aria-label']}</span>}
      <BaseOtp.Root
        render={<FieldBox variant="slots" />}
        id={id}
        aria-labelledby={labelId}
        dir="ltr"
        length={length}
        mask={mask}
        validationType={validationType}
        aria-required={props.required || undefined}
        readOnly={props.readOnly}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        onValueComplete={onValueComplete}
      >
        {Array.from({ length }, (_, index) => (
          <BaseOtp.Input
            render={<FieldControl variant="slot" />}
            key={index}
            ref={index === 0 ? ref : undefined}
            aria-labelledby={labelId}
          />
        ))}
      </BaseOtp.Root>
    </FormField>
  );
}
