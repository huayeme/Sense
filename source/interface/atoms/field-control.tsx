import type { ComponentProps, ReactElement } from 'react';
import { Icon, type IconName } from './icon.tsx';
import styles from './styles/input.module.css';

export type FieldBoxProps = ComponentProps<'div'> & {
  variant?: 'control' | 'stepper' | 'slots';
  size?: 'md';
  embedded?: boolean;
  suffix?: string;
  startIcon?: IconName;
  endSlot?: ReactElement;
};

export type FieldControlProps = ComponentProps<'input'> & { variant?: 'input' | 'numeric' | 'slot' | 'embedded' };

export function FieldBox({ variant = 'control', size, embedded, suffix, startIcon, endSlot, children, ...props }: FieldBoxProps) {
  return (
    <div {...props} className={styles[variant]} data-size={size} data-embedded={embedded || undefined} data-suffix={suffix ? '' : undefined} data-start={startIcon && ''} data-end={endSlot && ''}>
      {startIcon && <span className={styles.start}><FieldIcon icon={startIcon} /></span>}
      {children}
      {suffix && <span className={styles.suffix}>{suffix}</span>}
      {endSlot && <span className={styles.end}>{endSlot}</span>}
    </div>
  );
}

export function FieldControl({ variant = 'input', className, ...props }: FieldControlProps) {
  return <input {...props} className={className ? `${styles[variant]} ${className}` : styles[variant]} />;
}

export function FieldIcon({ icon }: { icon: IconName }) {
  return <Icon name={icon} size="sm" tone="inherit" />;
}

export function FieldButton({ variant, ...props }: ComponentProps<'button'> & { variant: 'step' | 'action' }) {
  return <button {...props} type="button" title={props.title ?? props['aria-label']} className={styles[variant]} />;
}

export function FieldAction({ icon, ...props }: ComponentProps<'button'> & { icon: IconName }) {
  return (
    <FieldButton {...props} variant="action">
      <FieldIcon icon={icon} />
    </FieldButton>
  );
}
