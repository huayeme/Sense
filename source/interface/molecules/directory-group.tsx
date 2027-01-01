import { useId, type ReactNode } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Row, Stack } from '../atoms/layout.tsx';

export interface DirectoryGroupProps {
  title: string;
  count?: number;
  children: ReactNode;
}

export function DirectoryGroup({ title, count, children }: DirectoryGroupProps) {
  const titleId = useId();
  return (
    <Stack role="group" aria-labelledby={titleId}>
      <Row>
        <Heading level={3} variant="group" id={titleId}>{title}</Heading>
        {count !== undefined && <Badge>{count}</Badge>}
      </Row>
      <Stack gap="xs">{children}</Stack>
    </Stack>
  );
}
