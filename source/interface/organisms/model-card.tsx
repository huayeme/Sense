import type { Ref } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Switch } from '../atoms/switch.tsx';
import { Text } from '../atoms/text.tsx';
import { usePlatform } from '../atoms/theme.tsx';
import { i18n } from '../i18n/index.ts';

const labels = i18n.models;
const capabilityFields = [
  ['image', 'image', i18n.settings.image],
  ['thinking', 'brain', labels.reasoning],
] as const;
const capacityFields = [
  ['contextWindow', labels.context], ['maxTokens', labels.maxOutput],
] as const;
const priceFields = [
  ['input', labels.inputPrice], ['output', labels.outputPrice],
  ['cacheRead', labels.cacheRead], ['cacheWrite', labels.cacheWrite],
] as const;

export interface ModelData {
  id: string;
  name: string;
  enabled: boolean;
  unavailable?: boolean;
  contextWindow: number;
  maxTokens: number;
  image: boolean;
  thinking: boolean;
  cost?: Partial<Record<typeof priceFields[number][0], number>>;
}

export interface ModelCardProps {
  model: ModelData;
  switchRef?: Ref<HTMLElement>;
  onEnabledChange?: (enabled: boolean) => void;
}

function displayPrice(amount?: number) {
  return amount == null ? i18n.ui.missing : labels.dollars(amount);
}

function ModelCapabilities({ model }: { model: ModelData }) {
  return (
    <Row wrap gap="md">
      <Row gap="xs"><Icon name="fileText" size="sm" /><Text variant="secondary">{i18n.settings.text}</Text></Row>
      {capabilityFields.map(([key, icon, label]) => model[key] && (
        <Row key={key} gap="xs"><Icon name={icon} size="sm" /><Text variant="secondary">{label}</Text></Row>
      ))}
      {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
    </Row>
  );
}

function capacity(value: number) {
  if (value >= 1_000_000) return labels.millions(Number((value / 1_000_000).toFixed(1)));
  if (value >= 1_000) return labels.thousands(Number((value / 1_000).toFixed(1)));
  return String(value);
}

function ModelMetric({ label, value, stacked }: { label: string; value: string; stacked?: boolean }) {
  const content = <><Text variant="secondary">{label}</Text><Text variant="label">{value}</Text></>;
  return stacked
    ? <Stack gap="xs" align="end">{content}</Stack>
    : <Row justify="between">{content}</Row>;
}

export function ModelCard({ model, switchRef, onEnabledChange }: ModelCardProps) {
  const mobile = usePlatform() === 'mobile';
  const name = model.name || model.id;
  const hasPrice = priceFields.some(([key]) => model.cost?.[key] != null);
  return (
    <Surface variant="card" role="article" aria-label={name}>
      <Stack gap="md">
        <Row>
          <Stack grow gap="xs">
            <Heading level={3}>{name}</Heading>
            {name !== model.id && <Text variant="secondary">{model.id}</Text>}
          </Stack>
          <Switch ref={switchRef} aria-label={i18n.prompts.enable(name)} checked={model.enabled}
            disabled={!onEnabledChange} onCheckedChange={onEnabledChange} />
        </Row>
        <ModelCapabilities model={model} />
      </Stack>
      <Stack gap="md">
        <Grid>
          {capacityFields.map(([key, label]) => (
            <ModelMetric key={key} label={label} value={capacity(model[key])} />
          ))}
        </Grid>
        <Separator />
        {hasPrice && <Text variant="caption">{labels.priceUnit}</Text>}
        <Grid columns={mobile ? 2 : 4}>
          {priceFields.map(([key, label]) => (
            <ModelMetric key={key} label={label} value={displayPrice(model.cost?.[key])} stacked={!mobile} />
          ))}
        </Grid>
      </Stack>
    </Surface>
  );
}
