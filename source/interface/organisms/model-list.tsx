import { useState } from 'react';
import { Button } from '../atoms/button.tsx';
import { Grid, Stack } from '../atoms/layout.tsx';
import { i18n } from '../i18n/index.ts';
import { EmptyState } from '../molecules/empty-state.tsx';
import { FilterBar } from '../molecules/filter-bar.tsx';
import { SearchField } from '../molecules/search-field.tsx';
import { ModelCard, type ModelCardData } from './model-card.tsx';

const filters = [
  { value: 'all', label: i18n.providers.allModels },
  { value: 'enabled', label: i18n.providers.connectedModels },
  { value: 'image', label: i18n.models.imageInput },
  { value: 'thinking', label: i18n.models.reasoning },
] as const;

type Filter = typeof filters[number]['value'];

export interface ModelListProps {
  models: readonly ModelCardData[];
  onEnabledChange?: (id: string, enabled: boolean) => void;
  onEdit?: (model: ModelCardData) => void;
  onAdd?: () => void;
}

export function ModelList({ models, onEnabledChange, onEdit, onAdd }: ModelListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const term = query.trim().toLowerCase();
  const visible = models.filter(model => (filter === 'all' || model[filter])
    && `${model.name} ${model.id}`.toLowerCase().includes(term));

  return (
    <Stack gap="lg">
      <FilterBar<Filter>
        search={<SearchField aria-label={i18n.chat.searchModels} placeholder={i18n.chat.searchModels}
          clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />}
        filter={{ 'aria-label': i18n.models.filter, options: filters, value: filter, onValueChange: next => setFilter(next ?? 'all') }}
        actions={onAdd && <Button icon="plus" onClick={onAdd}>{i18n.providers.addModel}</Button>}
      />
      {visible.length ? (
        <Grid columns="cards" gap="lg">
          {visible.map(model => (
            <ModelCard key={model.id} model={model}
              onEnabledChange={onEnabledChange && (enabled => onEnabledChange(model.id, enabled))}
              onEdit={onEdit && (() => onEdit(model))} />
          ))}
        </Grid>
      ) : <EmptyState icon="cpu" title={models.length ? i18n.providers.noMatches : i18n.providers.noModels} />}
    </Stack>
  );
}
