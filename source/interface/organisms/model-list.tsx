import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../atoms/button.tsx';
import { Grid, Stack } from '../atoms/layout.tsx';
import { i18n } from '../i18n/index.ts';
import { EmptyState } from '../molecules/empty-state.tsx';
import { FilterBar } from '../molecules/filter-bar.tsx';
import { SearchField } from '../molecules/search-field.tsx';
import { ModelCard } from './model-card.tsx';
import type { ModelData } from './model-fields.tsx';

const filters = [
  { value: 'all', label: i18n.providers.allModels },
  { value: 'enabled', label: i18n.providers.connectedModels },
  { value: 'image', label: i18n.models.imageInput },
  { value: 'thinking', label: i18n.models.reasoning },
] as const;

type Filter = typeof filters[number]['value'];
type CardControl = 'switch' | 'open';

function modelKey(model: ModelData) {
  return model.key ?? model.id;
}

function useListFocus(visible: readonly ModelData[]) {
  const filterRef = useRef<HTMLButtonElement>(null);
  const controls = useRef({ switch: new Map<string, HTMLElement>(), open: new Map<string, HTMLElement>() });
  const restore = useRef<(() => HTMLElement | null) | null>(null);

  function focusTarget(control: CardControl, index: number) {
    const elements = controls.current[control];
    const candidates = [...visible.slice(index), ...visible.slice(0, index).reverse()];
    for (const model of candidates) {
      const element = elements.get(modelKey(model));
      if (element) return element;
    }
    return filterRef.current;
  }

  function controlRef(control: CardControl, index: number) {
    const id = modelKey(visible[index]);
    return (node: HTMLElement | null) => {
      if (!node) return;
      const elements = controls.current[control];
      elements.set(id, node);
      return () => {
        elements.delete(id);
        // Capture focus before React removes the node and the browser resets focus to body.
        if (node === document.activeElement) restore.current = () => focusTarget(control, index);
      };
    };
  }

  useLayoutEffect(() => {
    const target = restore.current;
    restore.current = null;
    if (target && document.activeElement === document.body) target()?.focus();
  });

  return { filterRef, controlRef, focusTarget };
}

export interface ModelListProps {
  models: readonly ModelData[];
  onEnabledChange?: (id: string, enabled: boolean) => void;
  onOpen?: (model: ModelData, returnFocus: () => HTMLElement | null) => void;
  onAdd?: () => void;
}

export function ModelList({ models, onEnabledChange, onOpen, onAdd }: ModelListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const term = query.trim().toLowerCase();
  const visible = models.filter(model => (filter === 'all' || model[filter])
    && `${model.name} ${model.id}`.toLowerCase().includes(term));
  const { filterRef, controlRef, focusTarget } = useListFocus(visible);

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
            <ModelCard key={modelKey(model)} model={model}
              switchRef={controlRef('switch', index)} openRef={controlRef('open', index)}
              onEnabledChange={onEnabledChange && (enabled => onEnabledChange(model.id, enabled))}
              onOpen={onOpen && (() => onOpen(model, () => focusTarget('open', index)))} />
          ))}
        </Grid>
      ) : <EmptyState icon="cpu" title={models.length ? i18n.providers.noMatches : i18n.providers.noModels} />}
    </Stack>
  );
}
