import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Skeleton } from '../atoms/skeleton.tsx';

export interface SkeletonGroupProps {
  label: string;
  rows: readonly ('text' | 'control' | 'field' | 'directory')[];
}

export function SkeletonGroup({ label, rows }: SkeletonGroupProps) {
  return (
    <Stack role="status" aria-label={label} gap="md">
      {rows.map((row, index) => {
        if (row === 'field') {
          return (
            <Grid key={index} columns="split" align="center" gap="lg">
              <Skeleton />
              <Skeleton variant="control" />
            </Grid>
          );
        }
        if (row === 'directory') {
          return (
            <Row key={index}>
              <Skeleton variant="icon" />
              <Stack grow gap="xs">
                <Skeleton />
                <Skeleton />
              </Stack>
              <Skeleton variant="icon" />
            </Row>
          );
        }
        return <Skeleton key={index} variant={row} />;
      })}
    </Stack>
  );
}
