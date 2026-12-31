import { Button } from '../atoms/button.tsx';
import { Stack } from '../atoms/layout.tsx';
import { Status } from '../atoms/status.tsx';

export interface RetryStateProps {
  message: string;
  retryLabel: string;
  onRetry: () => void;
  loading?: boolean;
}

export function RetryState({ message, retryLabel, onRetry, loading }: RetryStateProps) {
  return (
    <Stack align="center">
      <Status tone="error">{message}</Status>
      <Button icon="refresh" loading={loading} onClick={onRetry}>{retryLabel}</Button>
    </Stack>
  );
}
