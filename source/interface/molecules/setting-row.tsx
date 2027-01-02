import type { ReactNode } from 'react';
import { FieldLayout, type FieldLayoutProps, Grid, Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';
import { Status } from '../atoms/status.tsx';

export interface SettingRowProps {
  label: string;
  htmlFor?: string;
  description?: string;
  error?: string;
  compact?: boolean;
  field?: FieldLayoutProps['size'];
  children: ReactNode;
}

export function SettingRow({ label, htmlFor, description, error, compact, field, children }: SettingRowProps) {
  const title = <Text variant="label">{label}</Text>;
  const details = (
    <Stack gap="xs" grow={compact && !!description}>
      {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : title}
      {description && <Text variant="secondary">{description}</Text>}
      {error && <Status tone="error">{error}</Status>}
    </Stack>
  );

  if (field) return <FieldLayout label={details} size={field}>{children}</FieldLayout>;

  return compact ? (
    <Row gap="lg" justify="between" wrap>
      {details}
      {children}
    </Row>
  ) : (
    <Grid columns="split" gap="lg" align="center">
      {details}
      <Stack>{children}</Stack>
    </Grid>
  );
}
