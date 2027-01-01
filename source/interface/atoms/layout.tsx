import type { AriaAttributes, AriaRole, ReactNode } from 'react';
import styles from './styles/layout.module.css';

interface LayoutProps extends AriaAttributes {
  id?: string;
  children: ReactNode;
  role?: AriaRole;
  gap?: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'section';
  align?: 'start' | 'center' | 'end' | 'stretch';
}

export interface StackProps extends LayoutProps {
  grow?: boolean;
  inset?: boolean;
  measure?: 'reading' | 'content' | 'form';
}

export interface RowProps extends LayoutProps {
  justify?: 'start' | 'center' | 'end' | 'between';
  wrap?: boolean;
}

export interface GridProps extends LayoutProps {
  columns?: 1 | 2 | 3 | 4 | 'trailing' | 'pair' | 'split' | 'cards' | 'balanced';
}

export function Stack({ gap = 'sm', align = 'stretch', grow, inset, measure, ...props }: StackProps) {
  return <div {...props} className={styles.stack} data-gap={gap} data-align={align} data-grow={grow || undefined} data-inset={inset || undefined} data-measure={measure} />;
}

export function Row({ gap = 'sm', align = 'center', justify = 'start', wrap, ...props }: RowProps) {
  return (
    <div
      {...props}
      className={styles.row}
      data-gap={gap}
      data-align={align}
      data-justify={justify}
      data-wrap={wrap || undefined}
    />
  );
}

export function Grid({ columns = 2, gap = 'sm', align = 'stretch', ...props }: GridProps) {
  const grid = <div {...props} className={styles.grid} data-gap={gap} data-align={align} data-columns={columns} />;
  return columns === 'pair' || columns === 'split' || columns === 'cards' || columns === 4
    ? <div className={styles.container}>{grid}</div> : grid;
}

export interface FieldLayoutProps {
  label: ReactNode;
  children: ReactNode;
  size: 'text' | 'number' | 'unit' | 'choice' | 'wide';
}

/** Keep a field's label and value aligned when swapping text for a control. */
export function FieldLayout({ label, children, size }: FieldLayoutProps) {
  return (
    <div className={styles.field} data-size={size}>
      <div className={styles.fieldLabel}>{label}</div>
      <div className={styles.fieldValue}>{children}</div>
    </div>
  );
}

export function IllustratedHeader({ children, illustration }: { children: ReactNode; illustration: ReactNode }) {
  return <div className={styles.illustration}>
    <div className={styles.caption}>{children}</div>
    <div className={styles.art}>{illustration}</div>
  </div>;
}
