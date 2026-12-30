import { Button as BaseButton } from '@base-ui/react/button';
import type { MouseEventHandler, Ref } from 'react';
import { buttonAttributes, buttonContent, type ButtonVariant } from '../styles/button.ts';
import { Icon, type IconName } from './icon.tsx';

export type { ButtonVariant };

export type ButtonProps = {
  variant?: ButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  loading?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
  'aria-describedby'?: string;
} & (
  | { children: string; icon?: IconName; 'aria-label'?: string }
  | { children?: never; icon: IconName; 'aria-label': string }
);

export function Button({
  children, icon, variant = 'secondary', type = 'button', disabled = false,
  loading = false, onClick, ref, 'aria-label': label, 'aria-describedby': description,
}: ButtonProps) {
  const iconOnly = !children?.trim();
  if (iconOnly && (!icon || !label?.trim())) throw new TypeError('An icon button requires an icon and an accessible name');

  return (
    <BaseButton
      {...buttonAttributes(variant, iconOnly, loading)}
      ref={ref}
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      aria-label={label}
      aria-describedby={description}
      aria-busy={loading || undefined}
    >
      <span {...buttonContent}>
        {icon && <Icon name={icon} tone="inherit" />}
        {!iconOnly && <span>{children}</span>}
      </span>
    </BaseButton>
  );
}
