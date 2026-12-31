import { Button } from '../atoms/button.tsx';
import { Input, type InputProps } from '../atoms/input.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';

export interface KeyValueRowProps {
  keyField: InputProps;
  valueField: InputProps;
  removeLabel: string;
  onRemove: () => void;
  disabled?: boolean;
}

export function KeyValueRow({ keyField, valueField, removeLabel, onRemove, disabled }: KeyValueRowProps) {
  return (
    <Row>
      <Stack grow>
        <Grid>
          <Input {...keyField} disabled={disabled || keyField.disabled} />
          <Input {...valueField} disabled={disabled || valueField.disabled} />
        </Grid>
      </Stack>
      <Button variant="destructive" icon="trash" aria-label={removeLabel} disabled={disabled} onClick={onRemove} />
    </Row>
  );
}
