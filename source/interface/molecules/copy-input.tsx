import { useRef } from 'react';
import type { FieldProps } from '../atoms/form-field.tsx';
import { Input, type InputProps } from '../atoms/input.tsx';
import { useClipboardCopy, type CopyButtonProps } from './copy-button.tsx';

export type CopyInputProps = FieldProps & Pick<CopyButtonProps, 'copyLabel' | 'copiedLabel' | 'failedLabel'> & {
  value: string;
  size?: InputProps['size'];
};

export function CopyInput({ value, copyLabel, copiedLabel, failedLabel, ...props }: CopyInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const { state, copy } = useClipboardCopy(value, () => input.current?.select());
  const icon = state === 'copied' ? 'check' : state === 'failed' ? 'alertCircle' : 'copy';
  const label = state === 'copied' ? copiedLabel : state === 'failed' ? failedLabel : copyLabel;

  return (
    <Input
      {...props}
      ref={input}
      value={value}
      readOnly
      endIcon={icon}
      endLabel={label}
      onEndClick={() => { if (state !== 'copying') void copy(); }}
    />
  );
}
