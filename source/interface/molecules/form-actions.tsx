import { Button } from '../atoms/button.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';

type Action = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
};

export interface FormActionsProps {
  submit: { label: string; form?: string; disabled?: boolean; loading?: boolean };
  cancel?: Action;
  destructive?: Action;
}

export function FormActions({ submit, cancel, destructive }: FormActionsProps) {
  return (
    <Stack gap="lg">
      <Separator />
      <Row justify={destructive ? 'between' : 'end'} wrap>
        {destructive && (
          <Button variant="destructive" disabled={submit.loading || destructive.disabled} onClick={destructive.onClick}>
            {destructive.label}
          </Button>
        )}
        <Grid columns={cancel ? 2 : 1}>
          {cancel && (
            <Button disabled={submit.loading || cancel.disabled} onClick={cancel.onClick}>{cancel.label}</Button>
          )}
          <Button type="submit" form={submit.form} variant="primary" disabled={submit.disabled} loading={submit.loading}>
            {submit.label}
          </Button>
        </Grid>
      </Row>
    </Stack>
  );
}
