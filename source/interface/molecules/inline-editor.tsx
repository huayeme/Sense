import { useLayoutEffect, useRef } from 'react';
import { Stack } from '../atoms/layout.tsx';
import { Textarea } from '../atoms/textarea.tsx';
import { FormActions } from './form-actions.tsx';

export interface InlineEditorProps {
  label: string;
  originalValue: string;
  value: string;
  onValueChange: (value: string) => void;
  saveLabel: string;
  cancelLabel: string;
  onSave: (value: string) => void;
  onCancel: () => void;
  loading?: boolean;
  autoFocus?: boolean;
  error?: string;
}

export function InlineEditor({
  label, originalValue, value, onValueChange, saveLabel, cancelLabel, onSave, onCancel, loading, error, autoFocus = true,
}: InlineEditorProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const disabled = !value.trim() || value.trim() === originalValue;

  useLayoutEffect(() => {
    const field = input.current;
    if (!field || !autoFocus) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [autoFocus]);

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (!disabled && !loading) onSave(value);
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        if (!loading) onCancel();
      }}
    >
      <Stack gap="lg">
        <Textarea
          ref={input}
          aria-label={label}
          value={value}
          onValueChange={onValueChange}
          readOnly={loading}
          error={error}
        />
        <FormActions submit={{ label: saveLabel, disabled, loading }} cancel={{ label: cancelLabel, onClick: onCancel }} />
      </Stack>
    </form>
  );
}
