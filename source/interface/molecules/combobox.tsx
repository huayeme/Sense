import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { useMemo, type Ref } from 'react';
import { comboboxParts } from './styles/combobox.ts';
import { usePortalContainer } from '../styles/theme.tsx';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';
import { Icon } from '../atoms/icon.tsx';
import type { SelectOption } from '../atoms/select.tsx';

export type ComboboxOption<Value extends string = string> = SelectOption<Value>;

export type ComboboxProps<Value extends string = string> = FieldProps & FieldValue<Value | null> & {
  options: readonly ComboboxOption<Value>[];
  emptyText: string;
  ref?: Ref<HTMLInputElement>;
};

export function Combobox<Value extends string>(props: ComboboxProps<Value>) {
  const { id, options, emptyText, value, defaultValue, onValueChange, required, readOnly, placeholder, ref } = props;
  const container = usePortalContainer();
  const items = useMemo(() => BaseCombobox.createItems<ComboboxOption<Value>, Value>(options, {
    getValue: option => option.value,
    getLabel: option => option.label,
  }), [options]);

  return (
    <FormField field={props}>
      <BaseCombobox.Root<Value, false, ComboboxOption<Value>>
        id={id}
        items={items}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        required={required}
        readOnly={readOnly}
        autoHighlight
      >
        <BaseCombobox.InputGroup {...comboboxParts.group}>
          <BaseCombobox.Input
            {...comboboxParts.input}
            ref={ref}
            aria-label={props['aria-label']}
            placeholder={placeholder}
          />
          <BaseCombobox.Trigger {...comboboxParts.trigger} aria-label={props['aria-label']}>
            <Icon name="chevronDown" size="sm" tone="inherit" />
          </BaseCombobox.Trigger>
        </BaseCombobox.InputGroup>
        <BaseCombobox.Portal container={container}>
          <BaseCombobox.Positioner {...comboboxParts.positioner} align="start">
            <BaseCombobox.Popup {...comboboxParts.popup}>
              <BaseCombobox.Empty {...comboboxParts.empty}>{emptyText}</BaseCombobox.Empty>
              <BaseCombobox.List {...comboboxParts.list}>
                {(option: ComboboxOption<Value>, index) => (
                  <BaseCombobox.Item
                    {...comboboxParts.item}
                    key={option.value}
                    value={option.value}
                    index={index}
                    disabled={option.disabled}
                  >
                    <span>{option.label}</span>
                    <BaseCombobox.ItemIndicator {...comboboxParts.indicator}>
                      <Icon name="check" size="sm" tone="inherit" />
                    </BaseCombobox.ItemIndicator>
                  </BaseCombobox.Item>
                )}
              </BaseCombobox.List>
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </BaseCombobox.Root>
    </FormField>
  );
}
