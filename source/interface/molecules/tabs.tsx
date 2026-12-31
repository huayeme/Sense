import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import { TabButton, TabLayout, TabPanel, TabStrip } from '../atoms/tab.tsx';

export interface TabItem<Value extends string = string> {
  value: Value;
  label: string;
  content: ReactNode;
  disabled?: boolean;
}

export type TabsProps<Value extends string = string> = {
  label: string;
  items: readonly TabItem<Value>[];
  onValueChange?: (value: Value | null) => void;
} & (
  | { value: Value | null; defaultValue?: never }
  | { value?: never; defaultValue?: Value }
);

export function Tabs<Value extends string>({ label, items, value, defaultValue, onValueChange }: TabsProps<Value>) {
  if (!label.trim()) throw new TypeError('Tabs requires an accessible name');
  return (
    <BaseTabs.Root render={<TabLayout />} value={value} defaultValue={defaultValue} onValueChange={onValueChange}>
      <BaseTabs.List render={<TabStrip />} aria-label={label}>
        {items.map(item => (
          <BaseTabs.Tab render={<TabButton />} key={item.value} value={item.value} disabled={item.disabled}>
            {item.label}
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
      {items.map(item => (
        <BaseTabs.Panel render={<TabPanel />} key={item.value} value={item.value} keepMounted>
          {item.content}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  );
}
