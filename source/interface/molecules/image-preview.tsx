import { Dialog } from '@base-ui/react/dialog';
import { Button, triggerElement } from '../atoms/button.tsx';
import { Image } from '../atoms/image.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Backdrop, Surface, SurfaceBody, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';

export interface ImagePreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  alt: string;
  title: string;
  closeLabel: string;
}

export function ImagePreview({ open, onOpenChange, src, alt, title, closeLabel }: ImagePreviewProps) {
  const container = usePortalContainer();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop render={<Backdrop />} forceRender />
        <Dialog.Popup render={<Surface variant="dialog" />} finalFocus>
          <Row justify="between">
            <Dialog.Title render={<SurfaceTitle />}>{title}</Dialog.Title>
            <Dialog.Close render={triggerElement(<Button variant="ghost" icon="close" aria-label={closeLabel} />)} />
          </Row>
          <SurfaceBody>
            <Stack align="center">
              <Image src={src} alt={alt} loading="eager" />
            </Stack>
          </SurfaceBody>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
