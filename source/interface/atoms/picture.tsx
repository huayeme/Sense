import type { Ref } from 'react';
import styles from './styles/image.module.css';

interface PictureProps {
  src: string; alt: string; label: string; diagram?: boolean; zoomed?: boolean; width?: number;
  ref?: Ref<HTMLImageElement>; onClick(x: number, y: number): void;
}
export function Picture({ src, alt, label, diagram, zoomed, width, ref, onClick }: PictureProps) {
  return <button className={styles.picture} type="button" aria-label={label} data-zoomed={zoomed} data-diagram={diagram || undefined}
    onClick={event => {
      const box = event.currentTarget.getBoundingClientRect();
      if (!event.detail) return onClick(0.5, 0.5);
      onClick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    }}>
    <img ref={ref} src={src} alt={alt} width={width} referrerPolicy="no-referrer" />
  </button>;
}
