import { Dialog } from '@base-ui/react/dialog';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, triggerElement } from '../atoms/button.tsx';
import { Picture } from '../atoms/picture.tsx';
import { Region } from '../atoms/region.tsx';
import { Row } from '../atoms/layout.tsx';
import { Backdrop, Surface, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';

export interface ImagePreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  alt: string;
  title: string;
  closeLabel: string;
  diagram?: boolean;
  zoomLabel?(zoomed: boolean, percent: number): string;
}

function Viewer({ src, alt, title, closeLabel, diagram, zoomLabel }: ImagePreviewProps) {
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const [large, zoom] = useState(false);
  const [percent, update] = useState(100);
  const center = useRef([0.5, 0.5]);
  function toggle(x = 0.5, y = 0.5) { center.current = [x, y]; zoom(!large); }
  useLayoutEffect(() => {
    const area = stage.current!, image = photo.current!;
    const resize = () => {
      if (!image.naturalWidth || !area.clientWidth) return;
      const fit = Math.min(area.clientWidth / image.naturalWidth, area.clientHeight / image.naturalHeight, 1);
      const scale = large ? Math.max(1, fit * 2) : fit;
      image.width = Math.round(image.naturalWidth * scale);
      update(Math.round(scale * 100));
      area.scrollLeft = image.width * center.current[0] - area.clientWidth / 2;
      area.scrollTop = image.height * center.current[1] - area.clientHeight / 2;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(area); image.addEventListener('load', resize); resize();
    return () => { observer.disconnect(); image.removeEventListener('load', resize); };
  }, [large, src]);
  const label = zoomLabel?.(large, percent) ?? `${percent}%`;
  return <>
    <Row justify="between">
      <Dialog.Title render={<SurfaceTitle variant="subtitle" />}>{title}</Dialog.Title>
      <Button variant="ghost" onClick={() => toggle()}>{label}</Button>
      <Dialog.Close render={triggerElement(<Button variant="ghost" icon="close" aria-label={closeLabel} />)} />
    </Row>
    <Region ref={stage} kind="scroll" centered><Picture src={src} alt={alt} label={label} ref={photo} diagram={diagram} zoomed={large} onClick={toggle} /></Region>
  </>;
}
export function ImagePreview(props: ImagePreviewProps) {
  const container = usePortalContainer();
  return <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
    <Dialog.Portal container={container}>
      <Dialog.Backdrop render={<Backdrop />} forceRender />
      <Dialog.Popup render={<Surface variant="viewer" />} finalFocus><Viewer {...props} /></Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
