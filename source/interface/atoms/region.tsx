import type { ComponentProps } from 'react';
import styles from './styles/region.module.css';

type RegionKind = 'split' | 'rail' | 'shade' | 'column' | 'bar' | 'scroll' | 'dock' | 'inset' | 'bounded' | 'fill' | 'illustration' | 'outgoing' | 'bubble' | 'preserve';
export function Region({ kind, centered, narrow, limited, ...props }: ComponentProps<'div'> & { kind: RegionKind; centered?: boolean; narrow?: boolean; limited?: boolean }) {
  return <div {...props} className={styles[kind]} data-centered={centered || undefined}
    data-narrow={narrow || undefined} data-limited={limited || undefined} />;
}
