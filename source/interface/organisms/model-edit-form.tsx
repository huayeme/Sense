import { useRef, useState } from 'react';
import { Input } from '../atoms/input.tsx';
import { Switch } from '../atoms/switch.tsx';
import { i18n } from '../i18n/index.ts';
import {
  capacityFields, type FieldKey, type ModelData, ModelFieldGroups, type ModelFormValue, priceFields,
} from './model-fields.tsx';

export interface ModelEditFormProps {
  id: string;
  value: ModelFormValue;
  onValueChange: (value: ModelFormValue) => void;
  onSave: (value: ModelFormValue) => void;
  levels?: ModelData['levels'];
  isIdTaken?: (id: string) => boolean;
  loading?: boolean;
}

type Errors = Partial<Record<FieldKey, string>>;

function validate(value: ModelFormValue, isIdTaken?: ModelEditFormProps['isIdTaken']) {
  const errors: Errors = {};
  const id = value.id.trim();
  if (!id) errors.id = i18n.models.idRequired;
  else if (/\s/.test(value.id)) errors.id = i18n.models.idWhitespace;
  else if (isIdTaken?.(id)) errors.id = i18n.models.duplicateId;
  for (const [key] of capacityFields) {
    const raw = value[key].trim();
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) <= 0) {
      errors[key] = i18n.models.positiveInteger;
    }
  }
  for (const [key] of priceFields) {
    const raw = value.cost?.[key]?.trim();
    if (raw && (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(Number(raw)))) {
      errors[key] = i18n.models.nonNegativeNumber;
    }
  }
  return errors;
}

export function ModelEditForm({ id, value, onValueChange, onSave, levels, isIdTaken, loading }: ModelEditFormProps) {
  const inputs = useRef<Partial<Record<FieldKey, HTMLInputElement | null>>>({});
  const [submitted, setSubmitted] = useState(false);
  const errors: Errors = submitted ? validate(value, isIdTaken) : {};
  const update = (patch: Partial<ModelFormValue>) => onValueChange({ ...value, ...patch });

  function render(key: FieldKey, label: string, fieldId: string) {
    if (key === 'image' || key === 'thinking') {
      return <Switch id={fieldId} aria-label={label} checked={value[key]} disabled={loading}
        onCheckedChange={checked => update({ [key]: checked })} />;
    }
    const common = {
      id: fieldId, 'aria-label': label, readOnly: loading, error: errors[key],
      ref: (input: HTMLInputElement | null) => { inputs.current[key] = input; },
    };
    if (key === 'name' || key === 'id') {
      return <Input {...common} required={key === 'id'} maxLength={256} value={value[key]}
        placeholder={key === 'name' ? i18n.models.nameHint : undefined}
        onValueChange={text => update({ [key]: text })} />;
    }
    if (key === 'contextWindow' || key === 'maxTokens') {
      return <Input {...common} required align="end" inputMode="numeric" value={value[key]}
        onValueChange={amount => update({ [key]: amount })} />;
    }
    return <Input {...common} align="end" inputMode="decimal" placeholder={i18n.ui.missing} value={value.cost?.[key] ?? ''}
      onValueChange={amount => update({ cost: { ...value.cost, [key]: amount } })} />;
  }

  return (
    <form id={id} noValidate onSubmit={event => {
      event.preventDefault();
      if (loading) return;
      const first = Object.keys(validate(value, isIdTaken))[0] as FieldKey | undefined;
      if (first) {
        setSubmitted(true);
        inputs.current[first]?.focus();
      } else onSave(value);
    }}>
      <ModelFieldGroups editing levels={value.thinking ? levels : undefined} render={render} />
    </form>
  );
}
