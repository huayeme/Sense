import type { Ref } from 'react';
import { linkAttributes } from '../styles/link.ts';

export interface LinkProps {
  href: string;
  children: string;
  target?: '_self' | '_blank';
  'aria-current'?: 'page' | 'location' | 'step';
  ref?: Ref<HTMLAnchorElement>;
}

export function Link({ href, children, target, 'aria-current': current, ref }: LinkProps) {
  if (!children.trim()) throw new TypeError('Link requires visible text');
  const url = URL.parse(href, 'https://sense.invalid/');
  if (!href.trim() || !url || !['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) {
    throw new TypeError('Invalid link destination');
  }
  return (
    <a
      {...linkAttributes}
      ref={ref}
      href={href}
      target={target}
      rel={target === '_blank' ? 'noopener noreferrer' : undefined}
      aria-current={current}
    >
      {children}
    </a>
  );
}
