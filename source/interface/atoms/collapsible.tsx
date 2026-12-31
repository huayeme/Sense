import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';
import type { ReactNode } from 'react';
import { DisclosureButton, DisclosureList, DisclosurePanel } from './disclosure.tsx';

export type CollapsibleProps = {
  label: string;
  children: ReactNode;
  disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
} & (
  | { open: boolean; defaultOpen?: never }
  | { open?: never; defaultOpen?: boolean }
);

export function Collapsible({ label, children, disabled, open, defaultOpen, onOpenChange }: CollapsibleProps) {
  return (
    <BaseCollapsible.Root
      render={<DisclosureList />}
      disabled={disabled}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      <BaseCollapsible.Trigger render={<DisclosureButton />}>{label}</BaseCollapsible.Trigger>
      <BaseCollapsible.Panel render={<DisclosurePanel />} keepMounted>{children}</BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  );
}
