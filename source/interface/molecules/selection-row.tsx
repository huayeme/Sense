import { useId, type ReactNode } from 'react';
import { Checkbox } from '../atoms/checkbox.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export interface SelectionRowProps {
  label: string;
  detail?: string;
  meta?: string;
  trailing?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function SelectionRow({ label, detail, meta, trailing, checked, disabled, onCheckedChange }: SelectionRowProps) {
  const id = useId();
  return (
    <Row>
      <Checkbox id={id} aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      <Stack grow gap="xs">
        <label htmlFor={id}><Text>{label}</Text></label>
        {detail && <label htmlFor={id}><Text variant="secondary">{detail}</Text></label>}
      </Stack>
      {meta && <label htmlFor={id}><Text variant="caption">{meta}</Text></label>}
      {trailing}
    </Row>
  );
}
