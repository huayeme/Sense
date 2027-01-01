import { Radio as BaseRadio } from '@base-ui/react/radio';
import type { ComponentProps } from 'react';
import { Icon, type IconName } from './icon.tsx';
import styles from './styles/choice.module.css';

export interface RadioProps {
  value: string;
  label: string;
  disabled?: boolean;
}

export function Radio({ value, label, disabled }: RadioProps) {
  return (
    <label className={styles.label}>
      <BaseRadio.Root className={styles.radio} value={value} disabled={disabled}>
        <BaseRadio.Indicator className={styles.dot} />
      </BaseRadio.Root>
      <span>{label}</span>
    </label>
  );
}

export type SegmentProps = RadioProps & { icon?: IconName };

export function Segment({ value, label, disabled, icon }: SegmentProps) {
  return (
    <BaseRadio.Root className={styles.segment} value={value} disabled={disabled}>
      {icon && <Icon name={icon} size="sm" tone="inherit" />}
      <span>{label}</span>
    </BaseRadio.Root>
  );
}

export type ChoiceSetProps = ComponentProps<'div'> & { variant?: 'group' | 'segmentedField' | 'segments' | 'toggles' };

export function ChoiceSet({ variant = 'group', ...props }: ChoiceSetProps) {
  return <div {...props} className={styles[variant]} />;
}

export function ChoiceTitle(props: ComponentProps<'div'>) {
  return <div {...props} className={styles.title} />;
}
