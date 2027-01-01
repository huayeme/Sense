import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { useMemo, type Ref } from 'react';
import { FieldAction, FieldBox, FieldControl } from '../atoms/field-control.tsx';
import { EmptyOption, OptionCheck, OptionLabel, OptionList, OptionRow } from '../atoms/option.tsx';
import { Surface, useAnchoredPopup } from '../atoms/surface.tsx';
import { FormField, type FieldProps, type FieldValue } from '../atoms/form-field.tsx';
import type { SelectOption } from '../atoms/select.tsx';

export type ComboboxOption<Value extends string = string> = SelectOption<Value>;

export type ComboboxProps<Value extends string = string> = FieldProps & FieldValue<Value | null> & {
  options: readonly ComboboxOption<Value>[];
  emptyText: string;
  ref?: Ref<HTMLInputElement>;
};

export function Combobox<Value extends string>(props: ComboboxProps<Value>) {
  const { id, options, emptyText, value, defaultValue, onValueChange, required, readOnly, placeholder, ref } = props;
  const { container, positioner } = useAnchoredPopup();
  const items = useMemo(() => BaseCombobox.createItems<ComboboxOption<Value>, Value>(options, {
    getValue: option => option.value,
    getLabel: option => option.label,
  }), [options]);

  const trigger = (
    <BaseCombobox.Trigger render={<FieldAction icon="chevronDown" />} aria-label={props['aria-label']} />
  );

  return (
    <FormField field={props}>
      <BaseCombobox.Root<Value, false, ComboboxOption<Value>>
        id={id}
        items={items}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        readOnly={readOnly}
        autoHighlight
      >
        <BaseCombobox.InputGroup render={<FieldBox endSlot={trigger} />}>
          <BaseCombobox.Input
            render={<FieldControl />}
            ref={ref}
            aria-label={props['aria-label']}
            aria-required={required || undefined}
            placeholder={placeholder}
          />
        </BaseCombobox.InputGroup>
        <BaseCombobox.Portal container={container}>
          <BaseCombobox.Positioner {...positioner} align="center">
            <BaseCombobox.Popup render={<Surface variant="list" />}>
              <BaseCombobox.Empty render={<EmptyOption />}>{emptyText}</BaseCombobox.Empty>
              <BaseCombobox.List render={<OptionList />}>
                {(option: ComboboxOption<Value>, index) => (
                  <BaseCombobox.Item
                    render={<OptionRow />}
                    key={option.value}
                    value={option.value}
                    index={index}
                    disabled={option.disabled}
                  >
                    <OptionLabel>{option.label}</OptionLabel>
                    <BaseCombobox.ItemIndicator render={<OptionCheck />} />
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
