import { Toggle as BaseToggle } from '@base-ui/react/toggle';
import type { Ref } from 'react';
import { toggleAttributes, toggleContent } from '../styles/toggle.ts';
import { Icon, type IconName } from './icon.tsx';

export type ToggleContent = {
  disabled?: boolean;
} & (
  | { label: string; icon?: IconName; 'aria-label'?: never }
  | { label?: never; icon: IconName; 'aria-label': string }
);

export type ToggleProps = ToggleContent & {
  value?: string;
  onPressedChange?: (pressed: boolean) => void;
  ref?: Ref<HTMLButtonElement>;
} & (
  | { pressed: boolean; defaultPressed?: never }
  | { pressed?: never; defaultPressed?: boolean }
);

export function Toggle({
  label, icon, 'aria-label': accessibleName, value, disabled, pressed, defaultPressed, onPressedChange, ref,
}: ToggleProps) {
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('Toggle requires a label or aria-label');
  return (
    <BaseToggle
      {...toggleAttributes(!label)}
      ref={ref}
      value={value}
      aria-label={accessibleName}
      disabled={disabled}
      pressed={pressed}
      defaultPressed={defaultPressed}
      onPressedChange={onPressedChange}
    >
      <span {...toggleContent}>
        {icon && <Icon name={icon} tone="inherit" />}
        {label && <span>{label}</span>}
      </span>
    </BaseToggle>
  );
}
