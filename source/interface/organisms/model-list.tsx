import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../atoms/button.tsx';
import { Grid, Stack } from '../atoms/layout.tsx';
import { i18n } from '../i18n/index.ts';
import { EmptyState } from '../molecules/empty-state.tsx';
import { FilterBar } from '../molecules/filter-bar.tsx';
import { SearchField } from '../molecules/search-field.tsx';
import { ModelCard, type ModelData } from './model-card.tsx';

const filters = [
  { value: 'all', label: i18n.providers.allModels },
  { value: 'enabled', label: i18n.providers.connectedModels },
  { value: 'image', label: i18n.models.imageInput },
  { value: 'thinking', label: i18n.models.reasoning },
] as const;

type Filter = typeof filters[number]['value'];

function useListFocus(visible: readonly ModelData[]) {
  const filterRef = useRef<HTMLButtonElement>(null);
  const switches = useRef(new Map<string, HTMLElement>());
  const restore = useRef<(() => HTMLElement | null) | null>(null);

  function focusTarget(index: number) {
    const candidates = [...visible.slice(index), ...visible.slice(0, index).reverse()];
    for (const model of candidates) {
      const element = switches.current.get(model.id);
      if (element) return element;
    }
    return filterRef.current;
  }

  function switchRef(index: number) {
    const id = visible[index].id;
    return (node: HTMLElement | null) => {
      if (!node) return;
      const elements = switches.current;
      elements.set(id, node);
      return () => {
        elements.delete(id);
        // Capture focus before React removes the node and the browser resets focus to body.
        if (node === document.activeElement) restore.current = () => focusTarget(index);
      };
    };
  }

  useLayoutEffect(() => {
    const target = restore.current;
    restore.current = null;
    if (target && document.activeElement === document.body) target()?.focus();
  });

  return { filterRef, switchRef };
}

export interface ModelListProps {
  models: readonly ModelData[];
  onEnabledChange?: (id: string, enabled: boolean) => void;
  onAdd?: () => void;
}

export function ModelList({ models, onEnabledChange, onAdd }: ModelListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const term = query.trim().toLowerCase();
  const visible = models.filter(model => (filter === 'all' || model[filter])
    && `${model.name} ${model.id}`.toLowerCase().includes(term));
  const { filterRef, switchRef } = useListFocus(visible);

  return (
    <Stack gap="lg">
      <FilterBar<Filter>
        search={<SearchField aria-label={i18n.chat.searchModels} placeholder={i18n.chat.searchModels}
          clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />}
        filter={{
          ref: filterRef, 'aria-label': i18n.models.filter, options: filters, value: filter,
          onValueChange: next => setFilter(next ?? 'all'),
        }}
        actions={onAdd && <Button icon="plus" onClick={onAdd}>{i18n.providers.addModel}</Button>}
      />
      {visible.length ? (
        <Grid columns="cards" gap="lg">
          {visible.map((model, index) => (
            <ModelCard key={model.id} model={model} switchRef={switchRef(index)}
              onEnabledChange={onEnabledChange && (enabled => onEnabledChange(model.id, enabled))} />
          ))}
        </Grid>
      ) : <EmptyState icon="cpu" title={models.length ? i18n.providers.noMatches : i18n.providers.noModels} />}
    </Stack>
  );
}
