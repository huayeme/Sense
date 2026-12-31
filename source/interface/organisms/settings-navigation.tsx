import { useRef, useState } from 'react';
import type { IconName } from '../atoms/icon.tsx';
import { Stack } from '../atoms/layout.tsx';
import { i18n } from '../i18n/index.ts';
import { EmptyState } from '../molecules/empty-state.tsx';
import { NavigationRow } from '../molecules/navigation-row.tsx';
import { SearchField } from '../molecules/search-field.tsx';

export interface SettingsEntry {
  id: string;
  label: string;
  icon: IconName;
  keywords?: readonly string[];
}

export interface SettingsNavigationProps {
  groups: readonly (readonly SettingsEntry[])[];
  current?: string;
  onSelect: (id: string) => void;
}

export function SettingsNavigation({ groups, current, onSelect }: SettingsNavigationProps) {
  const [query, setQuery] = useState('');
  const first = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const visible = groups.map(group => group.filter(item =>
    [item.label, ...(item.keywords ?? [])].some(label => label.toLowerCase().includes(term)),
  )).filter(group => group.length);

  return (
    <nav aria-label={i18n.chat.systemSettings} onKeyDown={event => {
      if (event.target !== search.current || event.nativeEvent.isComposing || !first.current) return;
      if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
      event.preventDefault();
      if (event.key === 'ArrowDown') first.current.focus();
      else onSelect(visible[0][0].id);
    }}>
      <Stack gap="section">
        <SearchField ref={search} aria-label={i18n.settings.searchSettings} placeholder={i18n.settings.searchSettings}
          clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />
        {visible.map((group, index) => (
          <Stack key={group[0].id} gap="xs">
            {group.map(item => (
              <NavigationRow key={item.id} ref={index === 0 && item === group[0] ? first : undefined}
                icon={item.icon} label={item.label} current={item.id === current} onClick={() => onSelect(item.id)} />
            ))}
          </Stack>
        ))}
        {!visible.length && <EmptyState title={i18n.ui.noSettings} icon="search" />}
      </Stack>
    </nav>
  );
}
