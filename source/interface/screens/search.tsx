import { Dialog } from '@base-ui/react/dialog';
import { useRef, useState, type KeyboardEvent } from 'react';
import { Backdrop, Button, EmptyState, Kbd, Row, SearchField, SearchResultItem, SkeletonGroup, Spinner,
  Stack, Status, Surface, SurfaceBody, Text, type IconName } from '../ui.ts';
import { i18n } from '../i18n/index.ts';
import { mountOverlay } from './screen.tsx';

export interface SearchItem { identity?: object; title: string; detail?: string; meta?: string; icon?: IconName }
export interface SearchOptions<T extends SearchItem> {
  title: string;
  search(query: string): {
    label: string; icon?: IconName; items: T[]; loading?: boolean; failure?: { label: string; retry(): void };
  }[];
  prepare(item: T, signal: AbortSignal): Promise<string | undefined>;
  onSelect(item: T): void;
  onClose(): void;
}

export function openGlobalSearchDialog<T extends SearchItem>(options: SearchOptions<T>) {
  const { title } = options;
  let query = '', groups = options.search(query), pending: AbortController | undefined;
  function close() {
    pending?.abort();
    options.onClose();
    view.dispose();
  }
  function Results() {
    const mobile = document.documentElement.hasAttribute('data-mobile');
    const input = useRef<HTMLInputElement>(null);
    const results = useRef<HTMLDivElement>(null);
    const [active, highlight] = useState(mobile ? -1 : 0);
    const [busy, wait] = useState<number>();
    const [error, fail] = useState<string>();
    const count = groups.reduce((n, group) => n + group.items.length, 0);
    function change(next: string) {
      pending?.abort(); wait(undefined); fail(undefined);
      query = next; highlight(mobile ? -1 : 0);
      results.current?.scrollTo(0, 0);
      refresh();
    }
    async function select(item: T, index: number) {
      pending?.abort();
      const { signal } = pending = new AbortController();
      wait(index); fail(undefined);
      const message = await options.prepare(item, signal).catch(() => i18n.chat.loadFailed);
      if (signal.aborted) return;
      if (message) { wait(undefined); fail(message); return; }
      pending = undefined;
      close(); options.onSelect(item);
    }
    function navigate(event: KeyboardEvent) {
      if (event.target !== input.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
      const items = results.current!.querySelectorAll<HTMLElement>('[data-result] [role=button]');
      if (!items.length) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        if (active < 0 && mobile) input.current?.blur();
        else (items[active] ?? items[0]).click();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = (items.length + (active < 0 ? (event.key === 'ArrowDown' ? 0 : -1) : active + (event.key === 'ArrowDown' ? 1 : -1))) % items.length;
        highlight(next); items[next].scrollIntoView({ block: 'nearest' });
      }
    }
    let cursor = 0;
    return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop render={<Backdrop />} forceRender />
        <Dialog.Popup aria-label={title} render={<Surface variant={mobile ? 'workspace' : 'panel'} />} initialFocus={input} onKeyDown={navigate}>
          <SurfaceBody variant="compact">
            <Row><Stack grow><SearchField ref={input} aria-label={title} placeholder={i18n.search.globalPlaceholder}
              clearLabel={i18n.ui.clear} value={query} onValueChange={change} /></Stack>
              <Button variant="ghost" aria-label={i18n.ui.closeTitle(title)} onClick={close}>{i18n.chat.cancel}</Button>
            </Row>
            {error && <Status tone="error">{error}</Status>}
          </SurfaceBody>
          <SurfaceBody ref={results} variant="scroll">
            <Stack gap="lg">
              {groups.map(group => !group.items.length && !group.loading && !group.failure ? null :
                <Stack key={group.label} role="group" aria-label={group.label}>
                  <Text variant="secondary">{group.label}</Text>
                  {group.items.map(item => {
                    const index = cursor++;
                    return <div key={index} data-result="" onMouseMove={() => { if (!mobile) highlight(index); }}>
                      <SearchResultItem title={item.title || i18n.chat.newTitle} detail={item.detail} query={query}
                        meta={item.meta} icon={item.icon ?? group.icon} highlighted={index === active} onClick={() => select(item, index)} />
                      {busy === index && <Spinner aria-label={i18n.chat.loading} />}
                    </div>;
                  })}
                  {group.loading && <SkeletonGroup label={i18n.chat.loading} rows={['directory']} />}
                  {group.failure && <div data-result=""><SearchResultItem title={group.failure.label} icon="alertCircle"
                    meta={i18n.chat.retry} highlighted={active === cursor++} onClick={group.failure.retry} /></div>}
                </Stack>)}
              {!count && !groups.some(g => g.failure || g.loading) && <EmptyState title={i18n.history.noResults} />}
            </Stack>
          </SurfaceBody>
          {!mobile && !!count && <Row justify="between"><Text variant="caption">{i18n.ui.results(title, count)}</Text>
            <Row><Kbd>{i18n.ui.up}</Kbd><Kbd>{i18n.ui.down}</Kbd><Text variant="caption">{i18n.history.select}</Text>
              <Kbd>{i18n.ui.enter}</Kbd><Text variant="caption">{i18n.ui.open}</Text></Row></Row>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>;
  }
  function refresh() { groups = options.search(query); view.refresh(); }
  const view = mountOverlay(() => <Results />);
  return refresh;
}
