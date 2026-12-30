import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { switchParts } from '../styles/choice.ts';
import { choiceProps, type ChoiceProps } from './choice.ts';

export type SwitchProps = ChoiceProps;

export function Switch(props: SwitchProps) {
  return (
    <label {...switchParts.label}>
      <BaseSwitch.Root {...switchParts.root} {...choiceProps(props)}>
        <BaseSwitch.Thumb {...switchParts.thumb} />
      </BaseSwitch.Root>
      {props.label && <span>{props.label}</span>}
    </label>
  );
}
