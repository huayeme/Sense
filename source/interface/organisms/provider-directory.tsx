import { useState } from 'react';
import { Button } from '../atoms/button.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { ProviderIcon } from '../atoms/provider-icon.tsx';
import { usePlatform } from '../atoms/theme.tsx';
import { i18n } from '../i18n/index.ts';
import { DirectoryGroup } from '../molecules/directory-group.tsx';
import { DirectoryRow } from '../molecules/directory-row.tsx';
import { EmptyState } from '../molecules/empty-state.tsx';
import { SearchField } from '../molecules/search-field.tsx';

export interface ProviderEntry {
  id: string;
  name: string;
  connected: boolean;
  detail: string;
  models?: readonly { id: string; name: string }[];
}

export interface ProviderDirectoryProps {
  providers: readonly ProviderEntry[];
  current?: string;
  onSelect: (id: string) => void;
  onAdd?: () => void;
}

export function ProviderDirectory({ providers, current, onSelect, onAdd }: ProviderDirectoryProps) {
  const platform = usePlatform();
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = ({ id, name }: { id: string; name: string }) => `${name} ${id}`.toLowerCase().includes(term);
  const visible = providers.flatMap(provider => {
    if (matches(provider)) return [provider];
    const model = provider.models?.find(matches);
    return model ? [{ ...provider, detail: model.name || model.id }] : [];
  });

  return (
    <Stack gap="section">
      <Row>
        <Stack grow>
          <SearchField aria-label={i18n.providers.searchCatalog} placeholder={i18n.providers.searchCatalog}
            clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />
        </Stack>
        {onAdd && <Button icon="plus" aria-label={i18n.custom.addProvider} onClick={onAdd} />}
      </Row>
      {[true, false].map(connected => {
        const entries = visible.filter(entry => entry.connected === connected);
        const title = connected ? i18n.providers.statusOnline : i18n.providers.statusOffline;
        return entries.length ? (
          <DirectoryGroup key={title} title={title} count={entries.length}>
            {entries.map(entry => (
              <DirectoryRow key={entry.id} title={entry.name} detail={entry.detail} current={current === entry.id}
                leading={<ProviderIcon provider={entry.id} size={platform === 'mobile' ? 'md' : 'lg'} />}
                onClick={() => onSelect(entry.id)} />
            ))}
          </DirectoryGroup>
        ) : null;
      })}
      {!visible.length && <EmptyState title={term ? i18n.custom.noMatches : i18n.custom.none} />}
    </Stack>
  );
}
