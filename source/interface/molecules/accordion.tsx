import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import type { ReactNode } from 'react';
import { accordionParts } from './styles/accordion.ts';
import { Icon } from '../atoms/icon.tsx';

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
      {...accordionParts.root}
      multiple={multiple}
      disabled={disabled}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      keepMounted
    >
      {items.map(item => (
        <BaseAccordion.Item {...accordionParts.item} key={item.value} value={item.value} disabled={item.disabled}>
          <BaseAccordion.Header {...accordionParts.header}>
            <BaseAccordion.Trigger {...accordionParts.trigger}>
              <span>{item.label}</span>
              <span {...accordionParts.arrow}><Icon name="chevronDown" size="sm" tone="inherit" /></span>
            </BaseAccordion.Trigger>
          </BaseAccordion.Header>
          <BaseAccordion.Panel {...accordionParts.panel}>
            <div {...accordionParts.content}>{item.content}</div>
          </BaseAccordion.Panel>
        </BaseAccordion.Item>
      ))}
    </BaseAccordion.Root>
  );
}
