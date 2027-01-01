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
    <Stack role="status" align="center" gap="sm" inset>
      {icon && <Icon name={icon} size="lg" tone="muted" />}
      <Text variant="secondary">{title}</Text>
      {description && <Text variant="caption">{description}</Text>}
    </Stack>
  );
}
