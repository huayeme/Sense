import type { ReactNode } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';

const labels = i18n.models;

export const identityFields = [['name', i18n.providers.modelName], ['id', labels.id]] as const;
export const capabilityFields = [
  ['text', 'fileText', i18n.settings.text], ['image', 'image', i18n.settings.image], ['thinking', 'brain', labels.reasoning],
] as const;
export const capacityFields = [
  ['contextWindow', labels.contextWindow, labels.context], ['maxTokens', labels.maxOutput, labels.maxOutput],
] as const;
export const priceFields = [
  ['input', labels.inputPrice], ['output', labels.outputPrice],
  ['cacheRead', labels.cacheRead], ['cacheWrite', labels.cacheWrite],
] as const;

interface ModelFields<Value> {
  id: string;
  name: string;
  contextWindow: Value;
  maxTokens: Value;
  image: boolean;
  thinking: boolean;
  cost?: Partial<Record<typeof priceFields[number][0], Value>>;
}

export interface ModelData extends ModelFields<number> {
  /** Stable identity when the model ID itself is editable. */
  key?: string;
  enabled: boolean;
  unavailable?: boolean;
}

export type ModelFormValue = ModelFields<string>;

export function displayPrice(amount?: number) {
  return amount == null ? i18n.ui.missing : labels.dollars(amount);
}

export function ModelIdentity({ model }: { model: ModelData }) {
  const name = model.name || model.id;
  return (
    <Stack grow gap="xs">
      <Heading level={3}>{name}</Heading>
      {name !== model.id && <Text variant="secondary">{model.id}</Text>}
    </Stack>
  );
}

export function ModelCapabilities({ model }: { model: ModelData }) {
  return (
    <Row wrap gap="md">
      {capabilityFields.map(([key, icon, label]) => (key === 'text' || model[key]) && (
        <Row key={key} gap="xs"><Icon name={icon} size="sm" /><Text variant="secondary">{label}</Text></Row>
      ))}
      {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
    </Row>
  );
}

interface FieldGroupsProps {
  identity: ReactNode;
  capabilities: ReactNode;
  capacity: ReactNode;
  prices: ReactNode;
}

export function ModelFieldGroups({ identity, capabilities, capacity, prices }: FieldGroupsProps) {
  return (
    <Stack gap="lg">
      {identity}
      {capabilities}
      <Separator />
      <Stack gap="md" role="group" aria-label={labels.capacity}>
        <Row justify="between"><Text variant="label">{labels.capacity}</Text><Text variant="secondary">{labels.tokens}</Text></Row>
        <Grid gap="md">{capacity}</Grid>
      </Stack>
      <Separator />
      <Stack gap="md" role="group" aria-label={labels.pricing}>
        <Row justify="between"><Text variant="label">{labels.prices}</Text><Text variant="secondary">{labels.priceUnit}</Text></Row>
        <Grid gap="md">{prices}</Grid>
      </Stack>
    </Stack>
  );
}
