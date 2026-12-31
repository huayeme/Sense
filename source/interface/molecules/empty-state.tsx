import { Heading } from '../atoms/heading.tsx';
import { Icon, type IconName } from '../atoms/icon.tsx';
import { Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: IconName;
}

export function EmptyState({ title, description, icon }: EmptyStateProps) {
  return (
    <Stack role="status" align="center">
      {icon && <Icon name={icon} size="lg" tone="muted" />}
      <Heading level={3}>{title}</Heading>
      {description && <Text variant="secondary">{description}</Text>}
    </Stack>
  );
}
