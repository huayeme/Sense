import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import type { ReactNode } from 'react';
import { DisclosureButton, DisclosureHeading, DisclosureItem, DisclosureList, DisclosurePanel } from '../atoms/disclosure.tsx';

export interface AccordionItem<Value extends string = string> {
  value: Value;
  label: string;
  content: ReactNode;
  disabled?: boolean;
}

export type AccordionProps<Value extends string = string> = {
  items: readonly AccordionItem<Value>[];
  multiple?: boolean;
  disabled?: boolean;
  onValueChange?: (value: Value[]) => void;
} & (
  | { value: Value[]; defaultValue?: never }
  | { value?: never; defaultValue?: Value[] }
);

export function Accordion<Value extends string>({
  items, multiple = false, disabled, value, defaultValue, onValueChange,
}: AccordionProps<Value>) {
  return (
    <BaseAccordion.Root<Value>
      render={<DisclosureList />}
      multiple={multiple}
      disabled={disabled}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      keepMounted
    >
      {items.map(item => (
        <BaseAccordion.Item render={<DisclosureItem />} key={item.value} value={item.value} disabled={item.disabled}>
          <BaseAccordion.Header render={<DisclosureHeading />}>
            <BaseAccordion.Trigger render={<DisclosureButton />}>{item.label}</BaseAccordion.Trigger>
          </BaseAccordion.Header>
          <BaseAccordion.Panel render={<DisclosurePanel grouped />}>{item.content}</BaseAccordion.Panel>
        </BaseAccordion.Item>
      ))}
    </BaseAccordion.Root>
  );
}
