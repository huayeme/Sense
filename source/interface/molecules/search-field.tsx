import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { FieldProps, FieldValue } from '../atoms/form-field.tsx';
import { Input } from '../atoms/input.tsx';

export type SearchFieldProps = FieldProps & FieldValue<string> & {
  clearLabel: string;
  ref?: Ref<HTMLInputElement>;
};

export function SearchField(props: SearchFieldProps) {
  const { value, defaultValue = '', onValueChange, clearLabel, ref, ...field } = props;
  if (!clearLabel.trim()) throw new TypeError('SearchField requires a clear label');
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const [draft, setDraft] = useState(defaultValue);
  const query = value ?? draft;
  const clearable = !!query && !field.readOnly && !field.disabled;

  useEffect(() => {
    const form = input.current?.form;
    if (!form || value !== undefined) return;
    function reset(event: Event) {
      queueMicrotask(() => { if (!event.defaultPrevented) setDraft(defaultValue); });
    }
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue, value]);

  function change(next: string) {
    if (value === undefined) setDraft(next);
    onValueChange?.(next);
  }

  function clear() {
    input.current?.focus({ preventScroll: true });
    change('');
  }

  return (
    <Input
      {...field}
      ref={input}
      type="search"
      startIcon="search"
      endIcon={clearable ? 'close' : undefined}
      endLabel={clearLabel}
      onEndClick={clear}
      value={query}
      onValueChange={change}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || !clearable) return;
        event.preventDefault();
        event.stopPropagation();
        clear();
      }}
    />
  );
}
