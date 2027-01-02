import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { switchParts } from './styles/choice.ts';
import { choiceProps, type ChoiceProps } from './choice.ts';
import { Spinner } from './spinner.tsx';

export type SwitchProps = ChoiceProps & { loading?: boolean };

export function Switch(props: SwitchProps) {
  return (
    <label {...switchParts.label}>
      <BaseSwitch.Root {...switchParts.root} {...choiceProps(props)} disabled={props.disabled || props.loading}
        aria-busy={props.loading || undefined}>
        {props.loading ? <Spinner size="sm" decorative /> : <BaseSwitch.Thumb {...switchParts.thumb} />}
      </BaseSwitch.Root>
      {props.label && <span>{props.label}</span>}
    </label>
  );
}
