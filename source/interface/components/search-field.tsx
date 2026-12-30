import { Input as BaseInput } from '@base-ui/react/input';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { inputParts } from '../styles/input.ts';
import { Button } from './button.tsx';
import { FormField, type FieldProps, type FieldValue } from './form-field.tsx';
import { Icon } from './icon.tsx';

export type SearchFieldProps = FieldProps & FieldValue<string> & {
  clearLabel: string;
  ref?: Ref<HTMLInputElement>;
};

export function SearchField(props: SearchFieldProps) {
  const { id, value, defaultValue = '', onValueChange, clearLabel, readOnly, disabled, ref } = props;
  if (!clearLabel.trim()) throw new TypeError('SearchField requires a clear label');
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const [draft, setDraft] = useState(defaultValue);
  const query = value ?? draft;
  const clearable = !!query && !readOnly && !disabled;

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
    <FormField field={props}>
      <div {...inputParts.control}>
        <span {...inputParts.icon}><Icon name="search" tone="inherit" /></span>
        <BaseInput
          {...inputParts.withAction}
          id={id}
          ref={input}
          type="search"
          aria-label={props['aria-label']}
          placeholder={props.placeholder}
          readOnly={readOnly}
          required={props.required}
          value={query}
          onValueChange={change}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing || !clearable) return;
            event.preventDefault();
            event.stopPropagation();
            clear();
          }}
        />
        {clearable && (
          <span {...inputParts.action}>
            <Button variant="ghost" icon="close" aria-label={clearLabel} onClick={clear} />
          </span>
        )}
      </div>
    </FormField>
  );
}
