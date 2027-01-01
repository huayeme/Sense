import type { Ref } from 'react';
import { imageAttributes } from './styles/image.ts';

export interface ImageProps {
  src: string;
  alt: string;
  size?: 'mark';
  loading?: 'lazy' | 'eager';
  onLoad?: () => void;
  onError?: () => void;
  ref?: Ref<HTMLImageElement>;
}

export function Image({ src, alt, size, loading = 'lazy', onLoad, onError, ref }: ImageProps) {
  if (!src.trim()) throw new TypeError('Image requires a source');
  return (
    <img
      {...imageAttributes}
      ref={ref}
      data-size={size}
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={onLoad}
      onError={onError}
    />
  );
}
