import type { Conversation, ViewState } from '../index.ts';
import type { Modal } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createActionBar, createButton, createSelectionCheckbox, createEmptyState,
  createSearchInput, createStatus, el,
} from '../components/index.ts';

interface HistoryOptions {
  title: string; workspace: ViewState['workspace'];
  createRow(item: Conversation, mode: 'select' | 'open', onOpen?: () => void): { root: HTMLElement; sync(): void; select(value: boolean): void };
  onOpen(item: Conversation): void; onLeave(): void;
  onRestore(items: Conversation[]): void; onDelete(items: Conversation[], done: () => void): void;
  onExport(trigger: HTMLButtonElement, items: Conversation[]): void;
}
type Row = {root: HTMLElement; item: Conversation; check?: ReturnType<typeof createSelectionCheckbox>; sync?(): void; select(value: boolean): void};

export function openHistory(modal: Modal, { title, workspace, createRow, onOpen, onRestore, onDelete, onExport, onLeave }: HistoryOptions) {
  const list = el('div', 'sense-side-list sense-history-list');
  let selecting = false;
  const modeButton = createButton(i18n.history.select, { onClick: () => setSelecting(!selecting) });
  let rows: Row[] = [];
  let visibleRows: Row[] = [];
  let empty: HTMLElement;
  const search = createSearchInput({
    placeholder: i18n.history.search, label: i18n.history.searchArchived,
    onChange() {
      filterRows();
      list.scrollTop = 0;
    },
  });
  const selection = el('div', 'sense-history-selection');
  const all = createSelectionCheckbox({
    label: i18n.history.selectList, caption: i18n.history.selectAll,
    onChange(checked) {
      for (const row of visibleRows) if (row.check) row.check.checked = checked;
      syncSelection();
    },
  });
  const countLabel = createStatus('');
  selection.append(modeButton, all.root, countLabel);

  const exportButton = createButton(i18n.history.export, { popup: 'menu', onClick: () => onExport(exportButton, selected()) });
  const restoreButton = createButton(i18n.history.unarchive, {
    onClick() {
      onRestore(selected());
      setSelecting(false);
    },
  });
  const deleteButton = createButton(i18n.chat.delete, {
    variant: 'destructive',
    onClick: () => onDelete(selected(), () => setSelecting(false)),
  });
  const commands = [exportButton, restoreButton, deleteButton];
  const actions = createActionBar({ left: selection, right: commands, wrap: true, flush: true });

  function setSelecting(next: boolean) {
    selecting = next;
    renderList();
    const focus = modeButton.disabled ? search.input : modeButton;
    focus.focus({ preventScroll: true });
  }

  function selected() {
    return rows.filter(row => row.check?.checked).map(row => row.item);
  }

  function syncSelection() {
    modeButton.disabled = !selecting && !visibleRows.length;
    if (!selecting) return;
    let count = 0;
    let hiddenCount = 0;
    for (const { root, check, select } of rows) {
      if (!check) continue;
      select(check.checked);
      if (!check.checked) continue;
      count++;
      if (root.hidden) hiddenCount++;
    }
    const visibleCount = count - hiddenCount;
    all.update({
      disabled: !visibleRows.length,
      checked: visibleCount > 0 && visibleCount === visibleRows.length,
      indeterminate: visibleCount > 0 && visibleCount < visibleRows.length,
    });
    countLabel.textContent = hiddenCount ? i18n.history.selectedHidden(count, hiddenCount) : i18n.history.selected(count);
    for (const button of commands) button.disabled = !count;
  }

  function filterRows() {
    const query = search.input.value.trim().toLowerCase();
    visibleRows = rows.filter(row => {
      row.root.hidden = !(row.item.title ?? '').toLowerCase().includes(query);
      return !row.root.hidden;
    });
    empty.hidden = !!visibleRows.length;
    syncSelection();
  }

  function renderList() {
    const scroll = list.scrollTop;
    const checked = new Set(selected());
    const archived = workspace.sessions.filter(item => item.archived);
    if (!archived.length) selecting = false;
    actions.hidden = !archived.length;
    modeButton.setLabel(selecting ? i18n.history.deselect : i18n.history.select);
    all.root.hidden = countLabel.hidden = !selecting;
    for (const button of commands) button.hidden = !selecting;
    list.replaceChildren();
    rows = archived.map(item => {
      const { root, sync, select } = createRow(item, selecting ? 'select' : 'open', selecting ? undefined : async () => {
        if (await page.back()) onOpen(item);
      });
      sync();
      list.append(root);
      if (!selecting) return { root, item, sync, select };
      const check = createSelectionCheckbox({ label: i18n.history.selectTitle(item.title ?? ''), onChange: syncSelection });
      check.checked = checked.has(item);
      root.prepend(check.root);
      return { root, item, check, select };
    });
    empty = createEmptyState({ title: rows.length ? i18n.history.noResults : i18n.history.empty });
    list.append(empty);
    filterRows();
    list.scrollTop = scroll;
  }

  const page = modal.pushSubpage({
    title,
    refreshParent: false, scroll: false,
    onEscape() {
      if (!selecting) return false;
      setSelecting(false);
      return true;
    },
    render(body) {
      const content = el('div', 'sense-history');
      if (document.documentElement.hasAttribute('data-mobile')) {
        content.classList.add('ui-section');
        content.append(search.root, actions, list);
      } else content.append(search.root, list, actions);
      body.append(content);
      renderList();
    },
    onBack() { onLeave(); },
  });
  search.input.focus({ preventScroll: true });
  return {
    renderList,
    syncCurrent() {
      if (selecting) return;
      for (const row of rows) row.sync?.();
    },
  };
}
