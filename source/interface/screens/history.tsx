import { useEffect, useRef, useState } from 'react';
import type { Conversation, ViewState } from '../index.ts';
import type { Modal } from './navigation.tsx';
import { i18n } from '../i18n/index.ts';
import { BatchActionBar, Button, ConversationIndicator, DirectoryRow, EmptyState, KeywordHighlight, type MenuItem, Region, Row, SearchField, SelectionRow, Stack, Surface } from '../ui.ts';
import { conversationSummary } from '../features/conversation-status.ts';
import { mountView } from './screen.tsx';

interface HistoryOptions {
  title: string; state: ViewState;
  onOpen(item: Conversation): void; onLeave(): void;
  onRestore(): void; onDelete(items: Conversation[]): void;
  exportOptions: readonly MenuItem[];
}
const { history: h, chat } = i18n;

function History({ options, open, escape }: {
  options: HistoryOptions; open(item: Conversation): void; escape: { current?: () => void };
}) {
  const [query, search] = useState('');
  const [checked, select] = useState<Set<Conversation>>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const archived = options.state.workspace.sessions.filter(item => item.archived);
  const match = query.trim().toLowerCase();
  const visible = archived.filter(item => !match || item.title?.toLowerCase().includes(match));
  const selected = archived.filter(item => checked?.has(item));
  useEffect(() => { queueMicrotask(() => input.current?.focus({ preventScroll: true })); }, []);
  useEffect(() => {
    escape.current = checked ? () => select(undefined) : undefined;
    return () => { escape.current = undefined; };
  }, [checked, escape]);
  function toggle(items: Conversation[], value: boolean) {
    const next = new Set(checked);
    for (const item of items) {
      if (value) next.add(item);
      else next.delete(item);
    }
    select(next);
  }
  return <Region kind="fill">
    <Row>
      <Stack grow><SearchField ref={input} aria-label={h.searchArchived} placeholder={h.search} clearLabel={i18n.ui.clear}
        value={query} onValueChange={value => { search(value); if (list.current) list.current.scrollTop = 0; }} /></Stack>
      {!!archived.length && <Button disabled={!checked && !visible.length} onClick={() => select(checked ? undefined : new Set())}>
        {checked ? h.deselect : h.select}
      </Button>}
    </Row>
    {checked && <BatchActionBar visibleCount={visible.length} selectedCount={selected.length}
      visibleSelectedCount={visible.filter(item => checked.has(item)).length} selectAllLabel={h.selectAll}
      selectionLabel={(count, hidden) => hidden ? h.selectedHidden(count, hidden) : h.selected(count)}
      onSelectAll={value => toggle(visible, value)} actions={[
        { id: 'export', label: h.export, items: options.exportOptions },
        { id: 'restore', label: h.unarchive, onClick() { options.onRestore(); select(undefined); } },
        { id: 'delete', label: chat.delete, destructive: true, onClick: () => options.onDelete(selected) },
      ]} />}
    <Region ref={list} kind="scroll">
      {!visible.length ? <EmptyState title={archived.length ? h.noResults : h.empty} /> : <Surface variant="group">
        {visible.map((item, i) => {
          const label = item.title || chat.newTitle;
          const { status, meta } = conversationSummary(item);
          const trailing = status ? <ConversationIndicator status={status} /> : null;
          return checked ? <SelectionRow key={item.id ?? i} label={label} meta={meta} trailing={trailing} checked={checked.has(item)}
            onCheckedChange={value => toggle([item], value)} /> : <DirectoryRow grouped key={item.id ?? i} meta={meta} trailing={trailing}
            title={<KeywordHighlight text={label} query={query.trim()} />} current={options.state.active === item} onClick={() => open(item)} />;
        })}
      </Surface>}
    </Region>
  </Region>;
}

export function openHistory(modal: Modal, options: HistoryOptions) {
  const escape: { current?: () => void } = {};
  let view: ReturnType<typeof mountView>;
  modal.pushSubpage({
    title: options.title, refreshParent: false,
    onEscape() { if (!escape.current) return false; escape.current(); return true; },
    render(body, page) {
      view = mountView(body, () => <History options={options} escape={escape} open={async item => {
        if (await page.back()) options.onOpen(item);
      }} />, true);
    },
    onBack() { view.dispose(); options.onLeave(); },
  });
  return { refresh() { view.refresh(); } };
}
