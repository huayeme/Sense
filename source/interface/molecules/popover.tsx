import { Popover as BasePopover } from '@base-ui/react/popover';
import type { ReactNode } from 'react';
import { popoverParts } from './styles/popover.ts';
import { usePortalContainer } from '../styles/theme.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';

export type PopoverProps = {
  trigger: ButtonTrigger;
  title: string;
  description?: string;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'inline-start' | 'inline-end';
  align?: 'start' | 'center' | 'end';
} & (
  | { open: boolean; onOpenChange: (open: boolean) => void; defaultOpen?: never }
  | { open?: never; onOpenChange?: (open: boolean) => void; defaultOpen?: boolean }
);

export function Popover({
  trigger, title, description, children, side = 'bottom', align = 'start', open, defaultOpen, onOpenChange,
}: PopoverProps) {
  const container = usePortalContainer();
  const disabled = trigger.props.disabled || trigger.props.loading;
  return (
    <BasePopover.Root modal={false} open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <BasePopover.Trigger disabled={disabled} render={triggerElement(trigger)} />
      <BasePopover.Portal container={container}>
        <BasePopover.Positioner {...popoverParts.positioner} side={side} align={align}>
          <BasePopover.Popup {...popoverParts.popup} finalFocus>
            <BasePopover.Title {...popoverParts.title}>{title}</BasePopover.Title>
            {description && <BasePopover.Description {...popoverParts.description}>{description}</BasePopover.Description>}
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
