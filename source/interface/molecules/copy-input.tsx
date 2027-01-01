import { useRef } from 'react';
import type { FieldProps } from '../atoms/form-field.tsx';
import { Input, type InputProps } from '../atoms/input.tsx';
import { useClipboardCopy, type CopyLabels } from './use-clipboard-copy.ts';

export type CopyInputProps = FieldProps & CopyLabels & {
  value: string;
  size?: InputProps['size'];
};

export function CopyInput({ value, copyLabel, copiedLabel, failedLabel, ...props }: CopyInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const { icon, label, copy, loading } = useClipboardCopy(value, { copyLabel, copiedLabel, failedLabel }, () => input.current?.select());

  return (
    <Input
      {...props}
      ref={input}
      value={value}
      readOnly
      endIcon={icon}
      endLabel={label}
      endBusy={loading}
      onEndClick={copy}
    />
  );
}
