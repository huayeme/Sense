import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group';
import { toggleGroupAttributes } from './styles/toggle-group.ts';
import { Toggle, type ToggleContent } from '../atoms/toggle.tsx';

export type ToggleGroupItem<Value extends string = string> = ToggleContent & { value: Value };

export type ToggleGroupProps<Value extends string = string> = {
  label: string;
  items: readonly ToggleGroupItem<Value>[];
  multiple?: boolean;
  orientation?: 'horizontal' | 'vertical';
  disabled?: boolean;
  onValueChange?: (value: Value[]) => void;
} & (
  | { value: readonly Value[]; defaultValue?: never }
  | { value?: never; defaultValue?: readonly Value[] }
);

export function ToggleGroup<Value extends string>({
  label, items, multiple = false, orientation = 'horizontal', disabled, value, defaultValue, onValueChange,
}: ToggleGroupProps<Value>) {
  if (!label.trim()) throw new TypeError('ToggleGroup requires an accessible name');
  if (!multiple && (value ?? defaultValue ?? []).length > 1) {
    throw new RangeError('A single-select ToggleGroup accepts at most one value');
  }
  const keys = new Set<string>(items.map(item => item.value));
  if (keys.has('') || keys.size !== items.length) {
    throw new TypeError('ToggleGroup items require unique non-empty values');
  }

  return (
    <BaseToggleGroup<Value>
      {...toggleGroupAttributes}
      aria-label={label}
      orientation={orientation}
      multiple={multiple}
      disabled={disabled}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
    >
      {items.map(item => <Toggle key={item.value} {...item} />)}
    </BaseToggleGroup>
  );
}
