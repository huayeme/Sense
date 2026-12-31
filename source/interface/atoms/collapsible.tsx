import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';
import type { ReactNode } from 'react';
import { collapsibleParts } from './styles/collapsible.ts';
import { Icon } from './icon.tsx';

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
      {...collapsibleParts.root}
      disabled={disabled}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      <BaseCollapsible.Trigger {...collapsibleParts.trigger}>
        <span>{label}</span>
        <span {...collapsibleParts.arrow}><Icon name="chevronDown" size="sm" tone="inherit" /></span>
      </BaseCollapsible.Trigger>
      <BaseCollapsible.Panel {...collapsibleParts.panel} keepMounted>
        <div {...collapsibleParts.content}>{children}</div>
      </BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  );
}
