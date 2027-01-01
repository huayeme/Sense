import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { checkboxParts } from './styles/choice.ts';
import { choiceProps, type ChoiceProps } from './choice.ts';
import { Icon } from './icon.tsx';

export type CheckboxProps = ChoiceProps & { indeterminate?: boolean; inline?: boolean };

export function Checkbox(props: CheckboxProps) {
  return (
    <label {...checkboxParts.label} data-inline={props.inline || undefined}>
      <BaseCheckbox.Root {...checkboxParts.root} {...choiceProps(props)} indeterminate={props.indeterminate}>
        <BaseCheckbox.Indicator {...checkboxParts.indicator}>
          <Icon name={props.indeterminate ? 'minus' : 'check'} size="sm" tone="inherit" />
        </BaseCheckbox.Indicator>
      </BaseCheckbox.Root>
      {props.label && <span>{props.label}</span>}
    </label>
  );
}
