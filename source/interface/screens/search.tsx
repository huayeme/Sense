import { SearchDialog, type SearchGroup, type SearchItem } from '../ui.ts';
import { i18n } from '../i18n/index.ts';
import { mountOverlay } from './screen.tsx';

export interface SearchOptions<T extends SearchItem> {
  title: string;
  search(query: string): SearchGroup<T>[];
  prepare(item: T, signal: AbortSignal): Promise<string | undefined>;
  onSelect(item: T): void;
  onClose(): void;
}

export function openGlobalSearchDialog<T extends SearchItem>(options: SearchOptions<T>) {
  let query = '', groups = options.search(query), error: string | undefined;
  let pending: { item: T; controller: AbortController } | undefined;
  function close() {
    pending?.controller.abort();
    options.onClose();
    view.dispose();
  }
  function change(next: string) {
    pending?.controller.abort();
    pending = undefined;
    error = undefined;
    query = next;
    refresh();
  }
  async function select(item: T) {
    // Results can be rebuilt while preparing a target. Match the same identity
    // used by the list, not the transient row object or its display text.
    if (pending && (pending.item.identity ?? pending.item) === (item.identity ?? item)) return;
    pending?.controller.abort();
    const controller = new AbortController();
    pending = { item, controller };
    error = undefined;
    view.refresh();
    const message = await options.prepare(item, controller.signal).catch(() => i18n.chat.loadFailed);
    if (controller.signal.aborted) return;
    pending = undefined;
    if (message) { error = message; view.refresh(); return; }
    close();
    options.onSelect(item);
  }
  function refresh() { groups = options.search(query); view.refresh(); }
  const view = mountOverlay(() => <SearchDialog title={options.title} query={query} groups={groups}
    busy={pending?.item} error={error} onQueryChange={change} onSelect={select} onClose={close} />);
  return refresh;
}
