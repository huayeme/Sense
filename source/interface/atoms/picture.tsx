import { useState, type Ref } from 'react';
import { Icon } from './icon.tsx';
import { Image } from './image.tsx';
import styles from './styles/image.module.css';

interface ThumbnailProps {
  thumbnail: true;
  src: string;
  alt: string;
  label?: string;
  retryLabel?: string;
  onClick?(): void;
}

function Thumbnail({ src, label, retryLabel, onClick }: ThumbnailProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const failed = state === 'failed';
  const content = <>
    {state !== 'ready' && <Icon name="image" tone={failed ? 'inherit' : 'muted'} />}
    {!failed && <Image src={src} alt="" loading="eager" onLoad={() => setState('ready')} onError={() => setState('failed')} />}
  </>;
  if (!label || !onClick) return <span className={styles.thumbnail} data-state={state} aria-hidden>{content}</span>;
  return <button type="button" className={styles.thumbnail} data-state={state}
    aria-label={failed ? retryLabel ?? label : label} title={failed ? retryLabel : undefined}
    aria-busy={state === 'loading'} aria-disabled={state === 'loading'}
    onClick={() => {
      if (failed) setState('loading');
      else if (state === 'ready') onClick();
    }}>{content}</button>;
}

type PictureProps = ThumbnailProps | {
  src: string; alt: string; label: string; thumbnail?: false; diagram?: boolean; zoomed?: boolean; width?: number;
  ref?: Ref<HTMLImageElement>; onClick(x: number, y: number): void;
};
export function Picture(props: PictureProps) {
  if (props.thumbnail) return <Thumbnail key={props.src} {...props} />;
  const { src, alt, label, diagram, zoomed, width, ref, onClick } = props;
  return <button className={styles.picture} type="button" aria-label={label} data-zoomed={zoomed} data-diagram={diagram || undefined}
    onClick={event => {
      const box = event.currentTarget.getBoundingClientRect();
      if (!event.detail) return onClick(0.5, 0.5);
      onClick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    }}>
    <img ref={ref} src={src} alt={alt} width={width} referrerPolicy="no-referrer" />
  </button>;
}
