import { useEffect, useRef, useState } from 'react';
import type { Conversation, ViewState } from '../index.ts';
import type { Modal } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import { BatchActionBar, Button, DirectoryRow, EmptyState, KeywordHighlight, Row, SearchField, SelectionRow, Stack, Surface } from '../ui.ts';
import { mountView } from './screen.tsx';

interface HistoryOptions {
  title: string; state: ViewState; meta(item: Conversation): string;
  onOpen(item: Conversation): void; onLeave(): void;
  onRestore(): void; onDelete(items: Conversation[]): void; onExport(): void;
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
  return <div className="sense-history">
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
        { id: 'export', label: h.export, items: Object.entries(chat.formats).map(([id, format]) => ({
          id, icon: 'download', label: chat.exportFormat(format), onSelect: options.onExport,
        })) },
        { id: 'restore', label: h.unarchive, onClick() { options.onRestore(); select(undefined); } },
        { id: 'delete', label: chat.delete, destructive: true, onClick: () => options.onDelete(selected) },
      ]} />}
    <div ref={list} className="sense-history-list">
      {!visible.length ? <EmptyState title={archived.length ? h.noResults : h.empty} /> : <Surface variant="group">
        {visible.map((item, i) => {
          const label = item.title || chat.newTitle;
          const meta = options.meta(item);
          return checked ? <SelectionRow key={item.id ?? i} label={label} meta={meta} checked={checked.has(item)}
            onCheckedChange={value => toggle([item], value)} /> : <DirectoryRow key={item.id ?? i} meta={meta}
            title={<KeywordHighlight text={label} query={query.trim()} />} current={options.state.active === item} onClick={() => open(item)} />;
        })}
      </Surface>}
    </div>
  </div>;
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
  return { syncCurrent() { view.refresh(); } };
}
