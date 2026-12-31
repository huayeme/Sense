import type { ComponentProps } from 'react';
import { buttonAttributes } from './styles/button.ts';
import styles from './styles/input.module.css';

export type FieldBoxProps = ComponentProps<'div'> & { variant?: 'control' | 'stepper' | 'slots' };
export type FieldControlProps = ComponentProps<'input'> & { variant?: 'input' | 'withAction' | 'numeric' | 'slot' };

export function FieldBox({ variant = 'control', ...props }: FieldBoxProps) {
  return <div {...props} className={styles[variant]} />;
}

export function FieldControl({ variant = 'input', ...props }: FieldControlProps) {
  return <input {...props} className={styles[variant]} />;
}

export function FieldIcon(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.icon} />;
}

export function FieldAction(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.action} />;
}

export function FieldButton({ variant, ...props }: ComponentProps<'button'> & { variant: 'step' | 'trigger' | 'toggle' }) {
  const attributes = variant === 'toggle' ? buttonAttributes('ghost', true, false) : { className: styles[variant] };
  return <button type="button" {...props} {...attributes} />;
}
