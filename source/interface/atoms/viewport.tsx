import type { ComponentProps } from 'react';
import './viewport.css';
import styles from './styles/region.module.css';

export function trackViewport() {
  const viewport = window.visualViewport;
  function fit() {
    if (!viewport || viewport.scale !== 1) return;
    const { style } = document.documentElement;
    style.setProperty('--visible-height', `${viewport.height}px`);
    style.setProperty('--visible-top', `${viewport.offsetTop}px`);
  }
  fit();
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);
  window.addEventListener('pageshow', fit);
}

export function Center({ cover, ...props }: ComponentProps<'div'> & { cover?: boolean }) {
  return <div {...props} className={cover ? styles.cover : styles.center} />;
}
