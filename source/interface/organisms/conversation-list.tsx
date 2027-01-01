import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Button } from '../atoms/button.tsx';
import { ConversationGroupHeading, ConversationMoreSlot, ConversationRowFrame } from '../atoms/chat.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Input } from '../atoms/input.tsx';
import { Stack } from '../atoms/layout.tsx';
import { Spinner } from '../atoms/spinner.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { DirectoryRow } from '../molecules/directory-row.tsx';
import { Menu, type MenuItem } from '../molecules/menu.tsx';

const { chat, ui } = i18n;

export interface ConversationEntry {
  id: string;
  title: string;
  meta?: string;
  starred?: boolean;
  unread?: boolean;
  busyLabel?: string;
  moreRef?: Ref<HTMLButtonElement>;
  actions?: readonly MenuItem[];
  onRename?: (title: string) => void | Promise<void>;
}

export interface ConversationListProps {
  items: readonly ConversationEntry[];
  current?: string;
  onSelect: (id: string) => void;
}

function ConversationRow({ item, current, onSelect }: Pick<ConversationListProps, 'current' | 'onSelect'> & {
  item: ConversationEntry;
}) {
  const opener = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const editing = draft !== null;
  useLayoutEffect(() => {
    if (editing) input.current?.select();
    else if (restoreFocus.current && document.activeElement === document.body) opener.current?.focus();
    restoreFocus.current = false;
  }, [editing]);

  async function commit(value: string) {
    if (saving) return;
    const title = value.trim();
    if (!title || title === item.title || !item.onRename) {
      setDraft(null);
      return;
    }
    setSaving(true);
    try {
      await item.onRename(title);
      setDraft(null);
    } catch {
      setFailed(true);
      if (restoreFocus.current && document.activeElement === document.body) input.current?.focus();
      restoreFocus.current = false;
    } finally { setSaving(false); }
  }

  if (editing) return (
    <Input ref={input} aria-label={chat.title} value={draft} maxLength={128} readOnly={saving}
      error={failed ? chat.renameFailed : undefined} onValueChange={text => { setDraft(text); setFailed(false); }}
      onBlur={event => { if (!failed) void commit(event.currentTarget.value); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || saving || !['Enter', 'Escape'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        restoreFocus.current = true;
        if (event.key === 'Escape') setDraft(null);
        else if (failed) void commit(event.currentTarget.value);
        else event.currentTarget.blur();
      }} />
  );

  const actions: MenuItem[] = [];
  if (item.onRename) actions.push({
    id: 'rename', icon: 'edit', label: chat.rename,
    onSelect: () => { setFailed(false); setDraft(item.title); },
  });
  if (item.actions) actions.push(...item.actions);
  const title = item.title || chat.newTitle;
  return (
    <ConversationRowFrame>
      <Stack grow>
        <DirectoryRow contained ref={opener} current={current === item.id} onClick={() => onSelect(item.id)}
          leading={<Icon name={item.starred ? 'star' : 'chat'} size="sm" tone="muted" />}
          title={<Text truncate>{title}</Text>} meta={item.meta}
          trailing={item.unread ? <span role="img" aria-label={chat.unread}><Icon name="bell" size="sm" /></span> : null} />
      </Stack>
      {item.busyLabel ? (
        <ConversationMoreSlot role="status" aria-label={item.busyLabel}>
          <Spinner size="sm" decorative />
        </ConversationMoreSlot>
      ) : actions.length > 0 && (
        <ConversationMoreSlot>
          <Menu items={actions} trigger={<Button ref={item.moreRef} variant="ghost" size="sm" icon="moreHorizontal"
            aria-label={ui.withMeta(item.unread ? chat.unreadMore : chat.more, title)} />} />
        </ConversationMoreSlot>
      )}
    </ConversationRowFrame>
  );
}

export function ConversationList({ items, current, onSelect }: ConversationListProps) {
  return (
    <Stack gap="lg">
      {[true, false].map(starred => {
        const group = items.filter(item => !!item.starred === starred);
        if (!group.length) return null;
        const label = starred ? chat.favorite : chat.recent;
        return (
          <Stack key={label} gap="xs" role="group" aria-label={label}>
            <ConversationGroupHeading><Heading level={3} variant="group">{label}</Heading></ConversationGroupHeading>
            {group.map(item => <ConversationRow key={item.id} item={item} current={current} onSelect={onSelect} />)}
          </Stack>
        );
      })}
    </Stack>
  );
}
