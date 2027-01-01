import type { ReactNode, Ref } from 'react';
import { linkAttributes } from './styles/link.ts';

export interface LinkProps {
  href: string;
  children: ReactNode;
  id?: string;
  title?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  target?: '_self' | '_blank';
  'aria-current'?: 'page' | 'location' | 'step';
  ref?: Ref<HTMLAnchorElement>;
}

export function Link({ href, children, target, ref, ...attributes }: LinkProps) {
  if (children == null || (typeof children === 'string' && !children.trim())) throw new TypeError('Link requires visible text');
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
      {...attributes}
    >
      {children}
    </a>
  );
}
