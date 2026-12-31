import type { ReactNode } from 'react';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export interface SettingRowProps {
  label: string;
  htmlFor?: string;
  description?: string;
  compact?: boolean;
  children: ReactNode;
}

export function SettingRow({ label, htmlFor, description, compact, children }: SettingRowProps) {
  const title = <Text variant="label">{label}</Text>;
  const details = (
    <Stack gap="xs">
      {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : title}
      {description && <Text variant="secondary">{description}</Text>}
    </Stack>
  );

  return compact ? (
    <Row gap="lg" justify="between">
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
