import { Button } from '../atoms/button.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export type QuoteBarProps = {
  label: string;
  text: string;
} & (
  | { clearLabel: string; onClear: () => void }
  | { clearLabel?: never; onClear?: never }
);

export function QuoteBar({ label, text, clearLabel, onClear }: QuoteBarProps) {
  if (!text) return null;
  return (
    <Row role="group" aria-label={label}>
      <Icon name="quote" tone="muted" />
      <Stack grow aria-live={onClear ? 'polite' : undefined}>
        <Text variant="secondary" truncate={!!onClear}>{text}</Text>
      </Stack>
      {onClear && <Button variant="ghost" icon="close" aria-label={clearLabel} onClick={onClear} />}
    </Row>
  );
}
