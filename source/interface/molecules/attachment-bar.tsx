import { useRef, type RefObject } from 'react';
import { Avatar } from '../atoms/avatar.tsx';
import { Button } from '../atoms/button.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';

export interface AttachmentItem {
  id: string;
  name: string;
  sizeLabel?: string;
  previewUrl?: string;
}

export type AttachmentBarProps = {
  label: string;
  items: readonly AttachmentItem[];
} & (
  | { addLabel: string; onAdd: () => void; removeLabel: (name: string) => string; onRemove: (id: string) => void }
  | { addLabel?: never; onAdd?: never; removeLabel: (name: string) => string; onRemove: (id: string) => void;
      addButtonRef: RefObject<HTMLButtonElement | null> }
  | { addLabel?: never; onAdd?: never; removeLabel?: never; onRemove?: never }
);

export function AttachmentBar(props: AttachmentBarProps) {
  const { label, items, addLabel, onAdd, removeLabel, onRemove } = props;
  const internalButton = useRef<HTMLButtonElement>(null);
  const addButton = 'addButtonRef' in props ? props.addButtonRef : internalButton;
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  if (!items.length && !onAdd) return null;

  return (
    <Row role="group" aria-label={label} wrap>
      {items.map((item, index) => (
        <Stack key={item.id} grow>
          <Row>
            {item.previewUrl
              ? <Avatar name={item.name} src={item.previewUrl} decorative />
              : <Icon name="fileText" tone="muted" />}
            <Stack grow gap="xs">
              <Text>{item.name}</Text>
              {item.sizeLabel && <Text variant="caption">{item.sizeLabel}</Text>}
            </Stack>
            {onRemove && (
              <Button
                ref={button => {
                  if (button) buttons.current.set(item.id, button);
                  else buttons.current.delete(item.id);
                }}
                variant="ghost"
                icon="close"
                aria-label={removeLabel(item.name)}
                onClick={() => {
                  const next = items[index + 1] ?? items[index - 1];
                  onRemove(item.id);
                  (next ? buttons.current.get(next.id) : addButton.current)?.focus();
                }}
              />
            )}
          </Row>
        </Stack>
      ))}
      {onAdd && <Button ref={addButton} variant="ghost" icon="plus" aria-label={addLabel} onClick={onAdd} />}
    </Row>
  );
}
