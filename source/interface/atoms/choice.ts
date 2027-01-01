import type { Ref } from 'react';

export type ChoiceProps = {
  id?: string;
  name?: string;
  value?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  ref?: Ref<HTMLElement>;
} & (
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string }
) & (
  | { checked: boolean; defaultChecked?: never }
  | { checked?: never; defaultChecked?: boolean }
);

export function choiceProps({
  id, name, value, label, 'aria-label': accessibleName, required, disabled, readOnly,
  checked, defaultChecked, onCheckedChange, ref,
}: ChoiceProps) {
  if (!(label ?? accessibleName)?.trim()) throw new TypeError('A label or aria-label is required');
  return {
    id, name, value, 'aria-label': accessibleName, 'aria-required': required || undefined, disabled, readOnly,
    checked, defaultChecked, onCheckedChange, ref,
  };
}
