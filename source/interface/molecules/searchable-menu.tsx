import { Select } from '@base-ui/react/select';
import { useState } from 'react';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';
import { FieldBox, FieldControl } from '../atoms/field-control.tsx';
import { EmptyOption, OptionGroupLabel, OptionLabel, OptionList, OptionRow } from '../atoms/option.tsx';
import { SelectItem, type SelectOption } from '../atoms/select.tsx';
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
  const [filtering, setFiltering] = useState(false);
  const searchable = groups.reduce((count, group) => count + group.items.length, 0) > 5;
  // Without a search field the list itself must own keyboard navigation.
  const select = (
    <Select.Root<Value> value={value} disabled={trigger.props.disabled || trigger.props.loading}
      onValueChange={next => { if (next !== null) onSelect(next); }}>
      <Select.Trigger render={triggerElement(trigger)} />
      <Select.Portal container={container}>
        <Select.Positioner {...positioner} side={side} align="center" alignItemWithTrigger={false}>
          <Select.Popup render={<Surface variant="picker" data-searchable={searchable || undefined} />} aria-label={searchLabel}>
            {searchable && <FieldBox embedded startIcon="search">
              <Select.Input render={<FieldControl variant="embedded" />} aria-label={searchLabel} placeholder={searchLabel} />
            </FieldBox>}
            {/* Base UI unmounts filtered items. Only the full list determines the grid's intrinsic size. */}
            {searchable && filtering && <OptionList flush inert aria-hidden="true">
              {groups.map(group => <div key={group.id}>
                {group.label && <OptionGroupLabel>{group.label}</OptionGroupLabel>}
                {group.items.map(item => <OptionRow key={item.value} compact><OptionLabel>{item.label}</OptionLabel></OptionRow>)}
              </div>)}
            </OptionList>}
            {searchable && <Select.Empty render={<EmptyOption />}>{emptyText}</Select.Empty>}
            <Select.List render={<OptionList flush />}>
              {groups.map(group => (
                <Select.Group key={group.id}>
                  {group.label && <Select.GroupLabel render={<OptionGroupLabel />}>{group.label}</Select.GroupLabel>}
                  {group.items.map(item => <SelectItem key={item.value} option={item} compact />)}
                </Select.Group>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
  return searchable ? <Select.FilterProvider autoHighlight onValueChange={query => setFiltering(!!query)}>
    {select}
  </Select.FilterProvider> : select;
}
