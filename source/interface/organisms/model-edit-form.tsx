import { Input } from '../atoms/input.tsx';
import { Grid, Stack } from '../atoms/layout.tsx';
import { Status } from '../atoms/status.tsx';
import { Switch } from '../atoms/switch.tsx';
import { i18n } from '../i18n/index.ts';
import { FormActions } from '../molecules/form-actions.tsx';
import { FormSection } from '../molecules/form-section.tsx';
import { SettingRow } from '../molecules/setting-row.tsx';
import { priceFields, type ModelFields } from './model-card.tsx';

export type ModelFormValue = ModelFields<string>;

export interface ModelEditFormProps {
  value: ModelFormValue;
  onValueChange: (value: ModelFormValue) => void;
  onSave: (value: ModelFormValue) => void;
  onCancel: () => void;
  loading?: boolean;
  error?: string;
}

export function ModelEditForm({ value, onValueChange, onSave, onCancel, loading, error }: ModelEditFormProps) {
  const labels = i18n.models;
  const update = (patch: Partial<ModelFormValue>) => onValueChange({ ...value, ...patch });
  const disabled = !value.id.trim();
  return (
    <form onSubmit={event => {
      event.preventDefault();
      if (!disabled && !loading) onSave(value);
    }}>
      <Stack gap="section">
        <FormSection title={labels.info}>
          <Input label={labels.id} required value={value.id} readOnly={loading} onValueChange={id => update({ id })} />
          <Input label={i18n.providers.modelName} placeholder={labels.nameHint} value={value.name}
            readOnly={loading} onValueChange={name => update({ name })} />
          <Grid gap="md">
            <Input label={labels.contextWindow} inputMode="numeric" value={value.contextWindow}
              readOnly={loading} onValueChange={contextWindow => update({ contextWindow })} />
            <Input label={labels.maxOutput} inputMode="numeric" value={value.maxTokens}
              readOnly={loading} onValueChange={maxTokens => update({ maxTokens })} />
          </Grid>
        </FormSection>
        <FormSection title={labels.capabilities}>
          <SettingRow compact label={labels.imageInput}>
            <Switch aria-label={labels.imageInput} checked={value.image} disabled={loading} onCheckedChange={image => update({ image })} />
          </SettingRow>
          <SettingRow compact label={labels.reasoning}>
            <Switch aria-label={labels.reasoning} checked={value.thinking} disabled={loading} onCheckedChange={thinking => update({ thinking })} />
          </SettingRow>
        </FormSection>
        <FormSection title={labels.pricing}>
          <Grid gap="md">
            {priceFields.map(([key, label]) => (
              <Input key={key} label={label} inputMode="decimal" placeholder={i18n.ui.missing}
                value={value.cost?.[key] ?? ''} readOnly={loading}
                onValueChange={amount => update({ cost: { ...value.cost, [key]: amount } })} />
            ))}
          </Grid>
        </FormSection>
        {error && <Status tone="error">{error}</Status>}
        <FormActions submit={{ label: i18n.prompts.save, disabled, loading }}
          cancel={{ label: i18n.chat.cancel, onClick: onCancel }} />
      </Stack>
    </form>
  );
}
