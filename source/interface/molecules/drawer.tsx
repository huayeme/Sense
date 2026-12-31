import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import type { ReactNode } from 'react';
import { drawerParts } from './styles/drawer.ts';
import { usePortalContainer } from '../styles/theme.tsx';
import { Button, triggerElement, type ButtonTrigger } from '../atoms/button.tsx';

export type DrawerProps = {
  side?: 'left' | 'right';
  title: string;
  closeLabel: string;
  description?: string;
  children: ReactNode;
} & (
  | { trigger?: ButtonTrigger; open: boolean; onOpenChange: (open: boolean) => void; defaultOpen?: never }
  | { trigger: ButtonTrigger; open?: never; onOpenChange?: (open: boolean) => void; defaultOpen?: boolean }
);

export function Drawer({
  side = 'right', title, closeLabel, description, children, trigger, open, defaultOpen, onOpenChange,
}: DrawerProps) {
  const container = usePortalContainer();
  return (
    <BaseDrawer.Root modal swipeDirection={side} open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger && (
        <BaseDrawer.Trigger
          disabled={trigger.props.disabled || trigger.props.loading}
          render={triggerElement(trigger)}
        />
      )}
      <BaseDrawer.Portal container={container}>
        <BaseDrawer.Backdrop {...drawerParts.backdrop} forceRender />
        <BaseDrawer.Viewport {...drawerParts.viewport}>
          <BaseDrawer.Popup {...drawerParts.popup} finalFocus>
            <div {...drawerParts.header}>
              <BaseDrawer.Title {...drawerParts.title}>{title}</BaseDrawer.Title>
              <BaseDrawer.Close render={triggerElement(<Button variant="ghost" icon="close" aria-label={closeLabel} />)} />
            </div>
            <BaseDrawer.Content {...drawerParts.content}>
              {description && <BaseDrawer.Description {...drawerParts.description}>{description}</BaseDrawer.Description>}
              {children}
            </BaseDrawer.Content>
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}
