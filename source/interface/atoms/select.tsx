import { Select as BaseSelect } from '@base-ui/react/select';
import type { Ref } from 'react';
import { OptionCheck, OptionList, OptionRow } from './option.tsx';
import { FloatingPositioner, Surface } from './surface.tsx';
import { selectParts } from './styles/select.ts';
import { usePortalContainer } from './theme.tsx';
import { Icon } from './icon.tsx';

export interface SelectOption<Value extends string = string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export type SelectProps<Value extends string = string> = {
  options: readonly SelectOption<Value>[];
  id?: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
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
  onValueChange, disabled, required, readOnly, ref,
}: SelectProps<Value>) {
  const container = usePortalContainer();
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('Select requires a label or aria-label');

  return (
    <BaseSelect.Root<Value>
      id={id}
      name={name}
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      disabled={disabled || options.length === 0}
      required={required}
      readOnly={readOnly}
    >
      <div {...selectParts.field}>
        {label && <BaseSelect.Label {...selectParts.label}>{label}</BaseSelect.Label>}
        <BaseSelect.Trigger {...selectParts.trigger} ref={ref} aria-label={accessibleName}>
          <BaseSelect.Value {...selectParts.value} placeholder={placeholder} />
          <BaseSelect.Icon {...selectParts.icon}>
            <Icon name="chevronDown" size="sm" tone="inherit" />
          </BaseSelect.Icon>
        </BaseSelect.Trigger>
      </div>
      <BaseSelect.Portal container={container}>
        <BaseSelect.Positioner render={<FloatingPositioner />} align="start" alignItemWithTrigger={false}>
          <BaseSelect.Popup render={<Surface variant="list" />}>
            <BaseSelect.List render={<OptionList />}>
              {options.map(option => (
                <BaseSelect.Item
                  render={<OptionRow />}
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  disabled={option.disabled}
                >
                  <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator render={<OptionCheck />} />
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
