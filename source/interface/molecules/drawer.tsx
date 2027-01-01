import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import type { ReactNode } from 'react';
import { Backdrop, LayerViewport, Surface, SurfaceBody, SurfaceDescription, SurfaceHeader, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';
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
        <BaseDrawer.Backdrop render={<Backdrop swipe />} forceRender />
        <BaseDrawer.Viewport render={<LayerViewport />}>
          <BaseDrawer.Popup render={<Surface variant="drawer" />} finalFocus>
            <SurfaceHeader>
              <BaseDrawer.Title render={<SurfaceTitle variant="subtitle" />}>{title}</BaseDrawer.Title>
              <BaseDrawer.Close render={triggerElement(<Button variant="ghost" icon="close" aria-label={closeLabel} />)} />
            </SurfaceHeader>
            <BaseDrawer.Content render={<SurfaceBody variant="scroll" />}>
              {description && <BaseDrawer.Description render={<SurfaceDescription variant="intro" />}>{description}</BaseDrawer.Description>}
              {children}
            </BaseDrawer.Content>
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}
