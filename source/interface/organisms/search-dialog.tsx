import { useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import type { IconName } from '../atoms/icon.tsx';
import { Kbd } from '../atoms/kbd.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Status } from '../atoms/status.tsx';
import { SurfaceBody } from '../atoms/surface.tsx';
import { Text } from '../atoms/text.tsx';
import { usePlatform } from '../atoms/theme.tsx';
import { i18n } from '../i18n/index.ts';
import { isPhysicalEnter } from '../keyboard.ts';
import type { ConversationStatus } from '../molecules/conversation-indicator.tsx';
import { EmptyState } from '../molecules/empty-state.tsx';
import { ModalLayer } from '../molecules/modal-layer.tsx';
import { SearchField } from '../molecules/search-field.tsx';
import { SearchResultItem } from '../molecules/search-result-item.tsx';
import { SkeletonGroup } from '../molecules/skeleton-group.tsx';

export interface SearchItem { identity?: object; title: string; detail?: string; meta?: string; icon?: IconName; status?: ConversationStatus }
export interface SearchGroup<T extends SearchItem> {
  label: string; items: readonly T[]; loading?: boolean; failure?: { label: string; retry(): void };
}
export interface SearchDialogProps<T extends SearchItem> {
  title: string; query: string; groups: readonly SearchGroup<T>[];
  busy?: T; error?: string;
  onQueryChange(query: string): void;
  onSelect(item: T): void;
  onClose(): void;
}

export function SearchDialog<T extends SearchItem>({
  title, query, groups, busy, error, onQueryChange, onSelect, onClose,
}: SearchDialogProps<T>) {
  const compact = usePlatform() === 'mobile';
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<object, HTMLElement>());
  const [selected, highlight] = useState<object>();
  const [hovered, hover] = useState<object>();
  const count = groups.reduce((n, group) => n + group.items.length, 0);
  const targets = groups.flatMap(group => {
    const keys = group.items.map(item => item.identity ?? item);
    if (group.failure) keys.push(group.failure);
    return keys;
  });
  const active = hovered && targets.includes(hovered) ? hovered : selected;
  function change(next: string) {
    hover(undefined);
    highlight(undefined);
    results.current?.scrollTo(0, 0);
    onQueryChange(next);
  }
  function navigate(event: KeyboardEvent) {
    if (event.target !== input.current || event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!targets.length) return;
    const index = active ? targets.indexOf(active) : -1;
    if (isPhysicalEnter(event.nativeEvent)) {
      event.preventDefault();
      if (!event.repeat) rows.current.get(targets[Math.max(0, index)])?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? (index + 1) % targets.length : (index <= 0 ? targets.length : index) - 1;
      hover(undefined);
      highlight(targets[next]);
      rows.current.get(targets[next])?.scrollIntoView({ block: 'nearest' });
    }
  }
  function row(item: SearchItem, select: () => void, index?: number) {
    const key = item.identity ?? item;
    const loading = !!busy && (busy.identity ?? busy) === key;
    return <div key={index} data-result="" onPointerMove={event => {
      if (event.pointerType === 'mouse' || (event.pointerType === 'pen' && !event.buttons)) hover(key);
    }} onPointerLeave={() => hover(undefined)}>
      <SearchResultItem ref={node => {
        if (node) rows.current.set(key, node);
        else rows.current.delete(key);
      }} title={item.title || i18n.chat.newTitle} detail={item.detail} query={query}
        meta={item.meta} icon={item.icon} highlighted={key === active} onClick={select}
        status={item.status} loading={loading} />
    </div>;
  }
  return <ModalLayer title={title} variant={compact ? 'workspace' : 'search'} initialFocus={input}
    onKeyDown={navigate} onClose={onClose}>
    <SurfaceBody variant="compact">
      <Row><Stack grow><SearchField ref={input} aria-label={title} placeholder={i18n.search.globalPlaceholder}
        clearLabel={i18n.ui.clear} value={query} onValueChange={change} /></Stack>
        <Button variant="ghost" aria-label={i18n.ui.closeTitle(title)} onClick={onClose}>{i18n.chat.cancel}</Button>
      </Row>
      {error && <Status tone="error">{error}</Status>}
    </SurfaceBody>
    <SurfaceBody ref={results} variant="scroll">
      <Stack gap="lg">
        {groups.map(group => !group.items.length && !group.loading && !group.failure ? null :
          <Stack key={group.label} role="group" aria-label={group.label}>
            <Heading level={3} variant="group">{group.label}</Heading>
            {group.items.map((item, index) => row(item, () => onSelect(item), index))}
            {group.loading && <SkeletonGroup label={i18n.chat.loading} rows={['directory']} />}
            {group.failure && row({ identity: group.failure, title: group.failure.label,
              icon: 'alertCircle', meta: i18n.chat.retry }, group.failure.retry)}
          </Stack>)}
        {!!query.trim() && !count && !error && !groups.some(g => g.failure || g.loading) && <EmptyState title={i18n.history.noResults} />}
      </Stack>
    </SurfaceBody>
    {!compact && !!count && <Stack gap="md"><Separator /><Row justify="between"><Text variant="caption">{i18n.ui.results(title, count)}</Text>
      <Row><Kbd>{i18n.ui.up}</Kbd><Kbd>{i18n.ui.down}</Kbd><Text variant="caption">{i18n.history.select}</Text>
        <Kbd>{i18n.ui.enter}</Kbd><Text variant="caption">{i18n.ui.open}</Text></Row></Row></Stack>}
  </ModalLayer>;
}
