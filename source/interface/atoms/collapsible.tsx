import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';
import type { ReactNode } from 'react';
import { DisclosureButton, DisclosureList, DisclosurePanel, type ActivityStatus } from './disclosure.tsx';

export type CollapsibleProps = {
  label: string;
  variant?: 'default' | 'activity';
  badge?: string;
  meta?: string;
  status?: ActivityStatus;
  children: ReactNode;
  disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
} & (
  | { open: boolean; defaultOpen?: never }
  | { open?: never; defaultOpen?: boolean }
);

export function Collapsible({ label, variant = 'default', badge, meta, status, children, disabled, open, defaultOpen, onOpenChange }: CollapsibleProps) {
  const card = variant === 'activity';
  return (
    <BaseCollapsible.Root
      render={<DisclosureList card={card} status={status} />}
      disabled={disabled}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      <BaseCollapsible.Trigger aria-label={card ? label : undefined}
        render={<DisclosureButton card={card} badge={badge} meta={meta} status={status} />}>{label}</BaseCollapsible.Trigger>
      <BaseCollapsible.Panel render={<DisclosurePanel card={card} />} keepMounted={!card}>{children}</BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  );
}
