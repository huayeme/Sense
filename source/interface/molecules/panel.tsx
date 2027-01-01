import { Dialog } from '@base-ui/react/dialog';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button, triggerElement } from '../atoms/button.tsx';
import { Row } from '../atoms/layout.tsx';
import { Backdrop, Surface, SurfaceBody, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';

export interface PanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel?: string;
  returnFocus?: () => HTMLElement | null;
  children: ReactNode;
  footer?: ReactNode;
}

export function Panel({ open, onClose, title, closeLabel, returnFocus, children, footer }: PanelProps) {
  const container = usePortalContainer();
  const popup = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (open) popup.current?.focus({ preventScroll: true });
  }, [open, title]);

  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop render={<Backdrop />} forceRender />
        <Dialog.Popup ref={popup} render={<Surface variant="panel" />} initialFocus={popup} finalFocus={returnFocus ?? true}>
          <Row justify="between">
            <Dialog.Title render={<SurfaceTitle variant="subtitle" />}>{title}</Dialog.Title>
            {closeLabel && <Dialog.Close render={triggerElement(<Button icon="close" variant="ghost" aria-label={closeLabel} />)} />}
          </Row>
          <SurfaceBody>{children}</SurfaceBody>
          {footer}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
