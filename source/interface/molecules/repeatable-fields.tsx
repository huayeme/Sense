import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { Button } from '../atoms/button.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { FormSection } from './form-section.tsx';

export interface RepeatableFieldsProps<Item extends { id: string }> {
  items: readonly Item[];
  title: (position: number, total: number) => string;
  addLabel: string;
  removeLabel: string;
  onAdd: () => void;
  onRemove: (item: Item) => void;
  children: (item: Item, firstInput: Ref<HTMLInputElement>) => ReactNode;
}

export function RepeatableFields<Item extends { id: string }>({
  items, title, addLabel, removeLabel, onAdd, onRemove, children,
}: RepeatableFieldsProps<Item>) {
  const addButton = useRef<HTMLButtonElement>(null);
  const lastInput = useRef<HTMLInputElement>(null);
  const adding = useRef(false);

  useLayoutEffect(() => {
    if (adding.current) lastInput.current?.focus();
    adding.current = false;
  }, [items.length]);

  function add() {
    adding.current = true;
    onAdd();
  }

  function remove(item: Item) {
    onRemove(item);
    addButton.current?.focus();
  }

  return (
    <Stack gap="md">
      {items.map((item, index) => (
        <FormSection
          key={item.id}
          title={title(index + 1, items.length)}
          actions={items.length > 1 && (
            <Button variant="destructive" onClick={() => remove(item)}>{removeLabel}</Button>
          )}
        >
          {children(item, index === items.length - 1 ? lastInput : null)}
        </FormSection>
      ))}
      <Row justify="end">
        <Button ref={addButton} icon="plus" onClick={add}>{addLabel}</Button>
      </Row>
    </Stack>
  );
}
