import type { ComponentProps, ReactElement } from 'react';
import { Icon, type IconName } from './icon.tsx';
import styles from './styles/input.module.css';

export type FieldBoxProps = ComponentProps<'div'> & {
  variant?: 'control' | 'stepper' | 'slots';
  size?: 'md';
  startIcon?: IconName;
  endSlot?: ReactElement;
};

export type FieldControlProps = ComponentProps<'input'> & { variant?: 'input' | 'numeric' | 'slot' };

export function FieldBox({ variant = 'control', size, startIcon, endSlot, children, ...props }: FieldBoxProps) {
  return (
    <div {...props} className={styles[variant]} data-size={size} data-start={startIcon && ''} data-end={endSlot && ''}>
      {startIcon && <span className={styles.start}><FieldIcon icon={startIcon} /></span>}
      {children}
      {endSlot && <span className={styles.end}>{endSlot}</span>}
    </div>
  );
}

export function FieldControl({ variant = 'input', className, title = '', ...props }: FieldControlProps) {
  return <input {...props} title={title} className={className ? `${styles[variant]} ${className}` : styles[variant]} />;
}

export function FieldIcon({ icon }: { icon: IconName }) {
  return <Icon name={icon} tone="inherit" />;
}

export function FieldButton({ variant, ...props }: ComponentProps<'button'> & { variant: 'step' | 'action' }) {
  return <button {...props} type="button" className={styles[variant]} />;
}

export function FieldAction({ icon, ...props }: ComponentProps<'button'> & { icon: IconName }) {
  return (
    <FieldButton {...props} variant="action">
      <FieldIcon icon={icon} />
    </FieldButton>
  );
}
