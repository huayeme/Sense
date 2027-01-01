import { useId, type ReactNode } from 'react';
import { Heading } from '../atoms/heading.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export interface FormSectionProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function FormSection({ title, description, actions, children }: FormSectionProps) {
  const titleId = useId();
  return (
    <Stack role="group" aria-labelledby={titleId}>
      <Stack gap="xs">
        <Row justify="between" wrap>
          <Heading level={3} variant="label" id={titleId}>{title}</Heading>
          {actions && <Row wrap>{actions}</Row>}
        </Row>
        {description && <Text variant="secondary">{description}</Text>}
      </Stack>
      <Stack gap="md">{children}</Stack>
    </Stack>
  );
}
