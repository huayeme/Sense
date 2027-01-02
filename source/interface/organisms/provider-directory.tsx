import { useState } from 'react';
import { Avatar } from '../atoms/avatar.tsx';
import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Stack } from '../atoms/layout.tsx';
import { ProviderIcon } from '../atoms/provider-icon.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { DirectoryRow } from '../molecules/directory-row.tsx';
import { EmptyState } from '../molecules/empty-state.tsx';
import { SearchField } from '../molecules/search-field.tsx';

export interface ProviderEntry {
  id: string;
  name: string;
  connected: boolean;
  custom?: boolean;
  detail: string;
  logo?: string;
  models?: readonly { id: string; name: string }[];
}

export interface ProviderDirectoryProps {
  providers: readonly ProviderEntry[];
  current?: string;
  onSelect: (id: string) => void;
  onAdd?: () => void;
  addDisabled?: boolean;
  onRetry?: () => void;
}

export function ProviderDirectory({ providers, current, onSelect, onAdd, addDisabled, onRetry }: ProviderDirectoryProps) {
  const { providers: p, custom } = i18n;
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = ({ id, name }: { id: string; name: string }) => `${name} ${id}`.toLowerCase().includes(term);
  const visible = providers.flatMap(entry => {
    if (matches(entry)) return [entry];
    const hits = entry.models?.filter(matches);
    if (!hits?.length) return [];
    const { name, id } = hits[0];
    const model = name && name !== id ? i18n.ui.withMeta(name, id) : id;
    return [{ ...entry, detail: hits.length === 1 ? model : p.moreMatches(model, hits.length) }];
  });
  const grouped = providers.some(entry => entry.connected);
  const add = p.custom.toLowerCase().includes(term) || p.apiKey.toLowerCase().includes(term) ? onAdd : undefined;
  return (
    <Stack gap="section">
      <SearchField aria-label={p.searchCatalog} placeholder={p.searchCatalog} clearLabel={i18n.ui.clear}
        value={query} onValueChange={setQuery} />
      {onRetry && <Button onClick={onRetry}>{custom.reload}</Button>}
      {[true, false].map(connected => {
        const entries = visible.filter(entry => entry.connected === connected);
        if (!entries.length) return null;
        const title = connected ? p.statusOnline : p.statusOffline;
        return <Stack key={title}>
          {grouped && <Heading level={3} variant="group">{p.group(title, entries.length)}</Heading>}
          <Surface variant="group">
            {entries.map(entry => <DirectoryRow grouped key={entry.id} title={entry.name} current={current === entry.id}
              leading={entry.logo || entry.custom ? <Avatar src={entry.logo} icon="server" size="sm" name={entry.name} decorative /> : <ProviderIcon provider={entry.id} />}
              detail={<Text variant="caption">{entry.detail}</Text>} onClick={() => onSelect(entry.id)} />)}
          </Surface>
        </Stack>;
      })}
      {add && <Surface variant="group">
        <DirectoryRow grouped leading={<Avatar icon="server" size="sm" name={p.custom} decorative />} settingKey="custom" title={p.custom}
          detail={<Text variant="caption">{p.apiKey}</Text>} disabled={addDisabled} onClick={add} />
      </Surface>}
      {!visible.length && !add && <EmptyState title={term ? p.catalogEmpty : custom.none} />}
    </Stack>
  );
}
