import { useId, useState } from 'react';
import { Button } from '../atoms/button.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Status } from '../atoms/status.tsx';
import { i18n } from '../i18n/index.ts';
import { Dialog } from '../molecules/dialog.tsx';
import { FormActions } from '../molecules/form-actions.tsx';
import { Panel } from '../molecules/panel.tsx';
import { ModelDetail } from './model-detail.tsx';
import { ModelEditForm } from './model-edit-form.tsx';
import { type ModelData, type ModelFormValue, priceFields } from './model-fields.tsx';

export interface ModelPanelProps {
  model?: ModelData;
  onClose: () => void;
  returnFocus?: () => HTMLElement | null;
  onSave?: (model: ModelData) => void | Promise<void>;
  isIdTaken?: (id: string) => boolean;
  removal?: { provider: string; isDefault?: boolean; onRemove: () => void | Promise<void> };
}

function editValue(model: ModelData): ModelFormValue {
  const { name, id, image, thinking, contextWindow, maxTokens, cost } = model;
  return {
    name, id, image, thinking, contextWindow: String(contextWindow), maxTokens: String(maxTokens),
    cost: Object.fromEntries(priceFields.map(([key]) => [key, String(cost?.[key] ?? '')])),
  };
}

function applyEdit(model: ModelData, value: ModelFormValue): ModelData {
  const cost: ModelData['cost'] = {};
  for (const [key] of priceFields) {
    const amount = value.cost?.[key]?.trim();
    if (amount) cost[key] = Number(amount);
  }
  return {
    ...model, ...value, name: value.name.trim(), contextWindow: Number(value.contextWindow),
    maxTokens: Number(value.maxTokens), cost,
  };
}

export function ModelPanel({ model, onClose, returnFocus, onSave, isIdTaken, removal }: ModelPanelProps) {
  const formId = useId();
  const [draft, setDraft] = useState<ModelFormValue | null>(null);
  const [confirmation, setConfirmation] = useState<'remove' | 'discard' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = !!model && !!draft && JSON.stringify(draft) !== JSON.stringify(editValue(model));
  const labels = i18n.models;

  function finish() {
    setDraft(null);
    setConfirmation(null);
    setError('');
  }

  function cancel() {
    if (busy || confirmation) return;
    if (!draft) onClose();
    else if (changed) setConfirmation('discard');
    else finish();
  }

  async function save(value: ModelFormValue) {
    if (!model || !onSave || busy || !changed) return;
    setBusy(true);
    setError('');
    try {
      await onSave(applyEdit(model, value));
      finish();
    } catch {
      setError(labels.editFailed);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removal || busy) return;
    setBusy(true);
    try {
      await removal.onRemove();
      finish();
      onClose();
    } catch {
      setConfirmation(null);
      setError(labels.removeFailed);
    } finally {
      setBusy(false);
    }
  }

  const footer = draft ? (
    <Stack>
      {error && <Status tone="error">{error}</Status>}
      <FormActions
        destructive={removal && { label: labels.remove, onClick: () => setConfirmation('remove') }}
        cancel={{ label: i18n.chat.cancel, onClick: cancel }}
        submit={{ form: formId, label: i18n.prompts.save, disabled: !changed, loading: busy }}
      />
    </Stack>
  ) : model && onSave && (
    <Stack gap="lg">
      <Separator />
      <Row justify="end">
        <Button variant="primary" onClick={() => setDraft(editValue(model))}>{i18n.custom.edit}</Button>
      </Row>
    </Stack>
  );

  return (
    <Panel open={!!model} title={draft ? labels.edit : labels.detail} onClose={cancel}
      closeLabel={draft ? undefined : i18n.ui.close} returnFocus={returnFocus} footer={footer}>
      {model && (draft ? (
        <ModelEditForm id={formId} value={draft} levels={model.levels} loading={busy}
          onValueChange={value => { setDraft(value); setError(''); }} onSave={save}
          isIdTaken={id => id !== model.id && !!isIdTaken?.(id)} />
      ) : <ModelDetail model={model} />)}
      {draft && model && (
        <Dialog danger open={!!confirmation} onOpenChange={open => { if (!open) setConfirmation(null); }}
          closeLabel={i18n.models.continueEditing}
          {...(confirmation === 'remove' && removal ? {
            title: labels.removeTitle(model.name || model.id),
            description: labels.removeDescription(removal.provider, !!removal.isDefault),
            confirm: { label: labels.removeModel, onConfirm: remove, loading: busy },
          } : {
            title: i18n.chat.discardTitle,
            description: labels.discardDescription,
            confirm: { label: i18n.chat.discard, onConfirm: finish },
          })} />
      )}
    </Panel>
  );
}
