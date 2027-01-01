import { Button as BaseButton } from '@base-ui/react/button';
import type { MouseEventHandler, ReactElement, Ref } from 'react';
import { buttonAttributes, buttonContent, buttonSpinner, type ButtonVariant } from './styles/button.ts';
import { Icon, type IconName } from './icon.tsx';
import { Spinner } from './spinner.tsx';

export type { ButtonVariant };

export type ButtonProps = {
  variant?: ButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  form?: string;
  large?: boolean;
  size?: 'xs' | 'sm' | 'md';
  round?: boolean;
  picker?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
  'aria-describedby'?: string;
  'aria-haspopup'?: 'dialog' | 'menu' | 'listbox';
  'aria-keyshortcuts'?: string;
  'aria-pressed'?: boolean;
  title?: string;
} & (
  | { children: string; icon?: IconName; 'aria-label'?: string }
  | { children?: never; icon: IconName; 'aria-label': string }
);

export type ButtonTrigger = ReactElement<ButtonProps, typeof Button>;

export function Button(props: ButtonProps) {
  return buttonElement(props);
}

export function triggerElement(trigger: ButtonTrigger, mode: 'button' | 'tooltip' | 'disabled' = 'button') {
  if (trigger.type !== Button) throw new TypeError('Expected a Button trigger');
  if (mode === 'tooltip') return buttonElement(trigger.props, true);
  return buttonElement({ ...trigger.props, type: 'button', disabled: mode === 'disabled' || trigger.props.disabled });
}

function buttonElement({
  children, icon, large, size, round, picker, title, 'aria-haspopup': popup, 'aria-keyshortcuts': shortcuts, 'aria-pressed': pressed, variant = 'secondary', type = 'button', form, disabled = false,
  loading = false, onClick, ref, 'aria-label': label, 'aria-describedby': description,
}: ButtonProps, tooltip = false) {
  const iconOnly = !children?.trim();
  if (iconOnly && (!icon || !label?.trim())) throw new TypeError('An icon button requires an icon and an accessible name');

  return (
    <BaseButton
      {...buttonAttributes(variant, iconOnly, loading)}
      data-picker={picker || undefined}
      data-large={large || undefined}
      data-size={size}
      data-round={round || undefined}
      ref={ref}
      type={type}
      form={form}
      onClick={onClick}
      disabled={disabled || loading}
      focusableWhenDisabled={loading || (tooltip && disabled)}
      title={tooltip ? undefined : (title ?? (iconOnly ? label : undefined))}
      aria-haspopup={popup}
      aria-keyshortcuts={shortcuts}
      aria-pressed={pressed}
      aria-label={label}
      {...(description && { 'aria-describedby': description })}
      aria-busy={loading || undefined}
    >
      <span {...buttonContent}>
        {icon && <Icon name={icon} tone="inherit" />}
        {!iconOnly && (
          <span onMouseEnter={picker && !tooltip && title === undefined ? event => {
            const el = event.currentTarget;
            if (el.scrollWidth > el.clientWidth) el.title = el.textContent ?? '';
            else el.removeAttribute('title');
          } : undefined}>{children}</span>
        )}
        {picker && <Icon name="chevronDown" size="sm" tone="inherit" />}
      </span>
      {loading && <span {...buttonSpinner}><Spinner decorative /></span>}
    </BaseButton>
  );
}
