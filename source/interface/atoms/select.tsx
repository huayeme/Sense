import { Select as BaseSelect } from '@base-ui/react/select';
import type { Ref } from 'react';
import { OptionCheck, OptionLabel, OptionList, OptionRow } from './option.tsx';
import { Surface, useAnchoredPopup } from './surface.tsx';
import { selectParts } from './styles/select.ts';
import { FieldBox, FieldIcon } from './field-control.tsx';
import { Spinner } from './spinner.tsx';

export interface SelectOption<Value extends string = string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export function SelectItem({ option, compact }: { option: SelectOption; compact?: boolean }) {
  return (
    <BaseSelect.Item render={<OptionRow compact={compact} />} value={option.value} label={option.label} disabled={option.disabled}>
      <BaseSelect.ItemText render={<OptionLabel />}>{option.label}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator render={<OptionCheck />} />
    </BaseSelect.Item>
  );
}

export type SelectProps<Value extends string = string> = {
  options: readonly SelectOption<Value>[];
  id?: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
  loading?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  onValueChange?: (value: Value | null) => void;
  ref?: Ref<HTMLButtonElement>;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
) & (
  | { value: Value | null; defaultValue?: never }
  | { value?: never; defaultValue?: Value | null }
);

export function Select<Value extends string>({
  options, id, name, label, 'aria-label': accessibleName, placeholder, value, defaultValue,
  onValueChange, disabled, loading, required, readOnly, ref,
}: SelectProps<Value>) {
  const { container, positioner } = useAnchoredPopup();
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('Select requires a label or aria-label');

  return (
    <BaseSelect.Root<Value>
      id={id}
      name={name}
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      disabled={disabled || loading || options.length === 0}
      readOnly={readOnly}
    >
      <div {...selectParts.field}>
        {label && <BaseSelect.Label {...selectParts.label}>{label}</BaseSelect.Label>}
        <FieldBox endSlot={loading ? <Spinner size="sm" decorative /> : <FieldIcon icon="chevronDown" />}>
          <BaseSelect.Trigger {...selectParts.trigger} ref={ref} aria-label={accessibleName} aria-required={required || undefined}
            aria-busy={loading || undefined}>
            <BaseSelect.Value {...selectParts.value} placeholder={placeholder} />
          </BaseSelect.Trigger>
        </FieldBox>
      </div>
      <BaseSelect.Portal container={container}>
        <BaseSelect.Positioner {...positioner} align="center" alignItemWithTrigger={false}>
          <BaseSelect.Popup render={<Surface variant="list" />}>
            <BaseSelect.List render={<OptionList />}>
              {options.map(option => <SelectItem key={option.value} option={option} />)}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
