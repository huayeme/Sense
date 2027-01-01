import { Popover as BasePopover } from '@base-ui/react/popover';
import type { ReactNode } from 'react';
import { Surface, useAnchoredPopup, SurfaceDescription, SurfaceTitle } from '../atoms/surface.tsx';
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
  trigger, title, description, children, side = 'bottom', align = 'center', open, defaultOpen, onOpenChange,
}: PopoverProps) {
  const { container, positioner } = useAnchoredPopup();
  const disabled = trigger.props.disabled || trigger.props.loading;
  return (
    <BasePopover.Root modal={false} open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <BasePopover.Trigger disabled={disabled} render={triggerElement(trigger)} />
      <BasePopover.Portal container={container}>
        <BasePopover.Positioner {...positioner} side={side} align={align}>
          <BasePopover.Popup render={<Surface variant="popover" />} finalFocus>
            <BasePopover.Title render={<SurfaceTitle variant="subtitle" />}>{title}</BasePopover.Title>
            {description && <BasePopover.Description render={<SurfaceDescription />}>{description}</BasePopover.Description>}
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
