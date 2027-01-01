import { Combobox } from '@base-ui/react/combobox';
import { useMemo } from 'react';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';
import { FieldBox, FieldControl } from '../atoms/field-control.tsx';
import { EmptyOption, OptionCheck, OptionGroupLabel, OptionLabel, OptionList, OptionRow } from '../atoms/option.tsx';
import type { SelectOption } from '../atoms/select.tsx';
import { Surface, useAnchoredPopup } from '../atoms/surface.tsx';

export interface SearchableMenuGroup<Value extends string = string> {
  id: string;
  label?: string;
  items: readonly SelectOption<Value>[];
}

export interface SearchableMenuProps<Value extends string = string> {
  trigger: ButtonTrigger;
  groups: readonly SearchableMenuGroup<Value>[];
  searchLabel: string;
  emptyText: string;
  value: Value | null;
  onSelect: (value: Value) => void;
  side?: 'top' | 'bottom';
}

export function SearchableMenu<Value extends string>({
  trigger, groups, searchLabel, emptyText, value, onSelect, side = 'bottom',
}: SearchableMenuProps<Value>) {
  const { container, positioner } = useAnchoredPopup();
  const items = useMemo(() => Combobox.createItems<SelectOption<Value>, Value>(groups, {
    getValue: item => item.value,
    getLabel: item => item.label,
  }), [groups]);

  const searchable = groups.reduce((count, group) => count + group.items.length, 0) > 5;
  return (
    <Combobox.Root<Value, false, SelectOption<Value>>
      items={items}
      value={value}
      onValueChange={next => { if (next !== null) onSelect(next); }}
      disabled={trigger.props.disabled || trigger.props.loading}
      autoHighlight
    >
      <Combobox.Trigger render={triggerElement(trigger)} />
      <Combobox.Portal container={container}>
        <Combobox.Positioner {...positioner} side={side} align="center">
          <Combobox.Popup render={<Surface variant="picker" />} aria-label={searchLabel} finalFocus>
            {searchable && <Combobox.InputGroup render={<FieldBox embedded startIcon="search" />}>
              <Combobox.Input render={<FieldControl variant="embedded" />} aria-label={searchLabel} placeholder={searchLabel} />
            </Combobox.InputGroup>}
            {searchable && <Combobox.Empty render={<EmptyOption />}>{emptyText}</Combobox.Empty>}
            <Combobox.List render={<OptionList flush />}>
              {(group: SearchableMenuGroup<Value>) => (
                <Combobox.Group key={group.id} items={group.items}>
                  {group.label && <Combobox.GroupLabel render={<OptionGroupLabel />}>{group.label}</Combobox.GroupLabel>}
                  <Combobox.Collection>
                    {(item: SelectOption<Value>) => (
                      <Combobox.Item render={<OptionRow compact />} key={item.value} value={item.value} disabled={item.disabled}>
                        <OptionLabel>{item.label}</OptionLabel>
                        <Combobox.ItemIndicator render={<OptionCheck />} />
                      </Combobox.Item>
                    )}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
