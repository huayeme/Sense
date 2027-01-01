import { useState, type Ref } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Switch } from '../atoms/switch.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';

const { models: labels, settings } = i18n;
const capabilityFields = [
  ['thinking', 'brain', settings.thinking], ['image', 'image', settings.image], ['classifier', 'layers', labels.classify],
] as const;
const priceFields = [
  ['input', labels.inputPrice], ['output', labels.outputPrice],
  ['cacheRead', labels.cacheInput], ['cacheWrite', labels.cacheOutput],
] as const;

export interface ModelData {
  id: string;
  name: string;
  enabled: boolean;
  editable?: boolean;
  unavailable?: boolean;
  contextWindow: number;
  maxTokens: number;
  image: boolean;
  thinking: boolean;
  classifier?: boolean;
  levels?: readonly string[];
  cost?: Partial<Record<typeof priceFields[number][0], number>>;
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
  const disabled = busy || readOnly;
  const name = model.name || model.id;
  const supported = capabilityFields.filter(([key]) => model[key]);
  async function toggle(enabled: boolean) {
    if (disabled || !onEnabledChange) return;
    const pending = onEnabledChange(enabled);
    if (!pending) return;
    setBusy(true);
    try { await pending; }
    finally { setBusy(false); }
  }
  return <Surface variant="group" role="article" aria-label={name}>
    <Stack gap="md">
      <Stack gap="xs">
        <Row justify="between" gap="xs">
          <Heading level={3} variant="body">{name}</Heading>
          <Row gap="xs">
            {model.editable && onDelete && <Button variant="destructive" icon="trash" aria-label={labels.delete}
              disabled={disabled} onClick={onDelete} />}
            {model.editable && onEdit && <Button variant="ghost" icon="edit" aria-label={labels.edit}
              disabled={disabled} onClick={onEdit} />}
            <Switch ref={switchRef} aria-label={i18n.prompts.enable(name)} checked={model.enabled}
              disabled={disabled || !onEnabledChange} onCheckedChange={toggle} />
          </Row>
        </Row>
        <Text variant="caption">{model.id}</Text>
      </Stack>
      {(supported.length > 0 || model.unavailable) && <Row wrap gap="lg">
        {supported.map(([key, icon, label]) => <Row key={key} gap="xs">
          <Icon name={icon} size="xs" tone="muted" /><Text variant="secondary">{label}</Text>
        </Row>)}
        {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
      </Row>}
      {!!model.levels?.length && <Row aria-label={labels.levels} wrap>
        {model.levels.map(level => <Text key={level} variant="secondary">{level}</Text>)}
      </Row>}
      <Grid gap="lg">
        <Metric label={labels.context} value={String(model.contextWindow)} />
        <Metric label={labels.maxOutput} value={String(model.maxTokens)} />
      </Grid>
      <Separator />
      {priceFields.some(([key]) => model.cost?.[key] != null) && <Text variant="caption">{labels.priceUnit}</Text>}
      <Grid gap="lg">{priceFields.map(([key, label]) => {
        const amount = model.cost?.[key];
        return <Metric key={key} label={label} value={amount == null ? i18n.ui.missing : labels.dollars(amount)} />;
      })}</Grid>
    </Stack>
  </Surface>;
}
