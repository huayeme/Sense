import { useState, type Ref } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Status } from '../atoms/status.tsx';
import { Switch } from '../atoms/switch.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { capabilityFields, priceFields, type ModelSpec } from '../model-fields.ts';

const { models: labels } = i18n;

export interface ModelData extends ModelSpec {
  enabled: boolean;
  editable?: boolean;
  unavailable?: boolean;
  classifier?: boolean;
  levels?: readonly string[];
}

export interface ModelCardProps {
  model: ModelData;
  switchRef?: Ref<HTMLElement>;
  readOnly?: boolean;
  onEnabledChange?: (enabled: boolean) => void | Promise<void>;
  onEdit?: () => void;
  onDelete?: () => void;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <Row justify="between" wrap gap="xs"><Text variant="secondary">{label}</Text><Text variant="label">{value}</Text></Row>;
}

export function ModelCard({ model, switchRef, readOnly, onEnabledChange, onEdit, onDelete }: ModelCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const disabled = busy || readOnly;
  const name = model.name || model.id;
  const supported = capabilityFields.filter(({ key }) => model[key]);
  async function toggle(enabled: boolean) {
    if (disabled || !onEnabledChange) return;
    fail('');
    setBusy(true);
    try { await onEnabledChange(enabled); }
    catch { fail(enabled ? labels.enableFailed : labels.disableFailed); }
    finally { setBusy(false); }
  }
  return <Surface variant="card" role="article" aria-label={name}>
    <Stack gap="md">
      <Stack gap="xs">
        <Grid columns="trailing" align="center" gap="xs">
          <Heading level={3} variant="card">{name}</Heading>
          <Row gap="xs" wrap justify="end">
            {model.editable && onDelete && <Button variant="destructive" size="sm" icon="trash" aria-label={labels.delete}
              disabled={disabled} onClick={onDelete} />}
            {model.editable && onEdit && <Button variant="ghost" size="sm" icon="edit" aria-label={labels.edit}
              disabled={disabled} onClick={onEdit} />}
            <Switch ref={switchRef} aria-label={i18n.prompts.enable(name)} checked={model.enabled}
              disabled={disabled || !onEnabledChange} loading={busy} onCheckedChange={toggle} />
          </Row>
        </Grid>
        {name !== model.id && <Text variant="caption">{model.id}</Text>}
        {error && <Status tone="error">{error}</Status>}
      </Stack>
      {(supported.length > 0 || model.unavailable) && <Row wrap gap="lg">
        {supported.map(({ key, icon, label }) => <Row key={key} gap="xs">
          <Icon name={icon} size="xs" tone="muted" /><Text variant="secondary">{label}</Text>
        </Row>)}
        {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
      </Row>}
      {!!model.levels?.length && <Row aria-label={labels.levels} wrap>
        {model.levels.map(level => <Text key={level} variant="secondary">{level}</Text>)}
      </Row>}
      <Grid gap="md">
        <Metric label={labels.context} value={String(model.contextWindow)} />
        <Metric label={labels.maxOutput} value={String(model.maxTokens)} />
      </Grid>
      <Separator />
      {priceFields.some(({ key }) => model.cost?.[key] != null) && <Text variant="caption">{labels.priceUnit}</Text>}
      <Grid gap="md">{priceFields.map(({ key, label }) => {
        const amount = model.cost?.[key];
        return <Metric key={key} label={label} value={amount == null ? i18n.ui.missing : labels.dollars(amount)} />;
      })}</Grid>
    </Stack>
  </Surface>;
}
