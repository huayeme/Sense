import type { ComponentProps } from 'react';
import styles from './styles/region.module.css';

type RegionKind = 'split' | 'rail' | 'shade' | 'column' | 'bar' | 'scroll' | 'dock' | 'inset' | 'bounded' | 'fill';

export function Region({ kind, centered, narrow, limited, fade, divided, ...props }: ComponentProps<'div'> & {
  kind: RegionKind; centered?: boolean; narrow?: boolean; limited?: boolean; fade?: boolean; divided?: boolean;
}) {
  return <div {...props} className={styles[kind]}
    data-centered={centered || undefined} data-narrow={narrow || undefined}
    data-limited={limited || undefined} data-fade={fade || undefined}
    data-divided={divided || undefined} />;
}
