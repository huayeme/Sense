import type { Ref } from 'react';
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

const labels = i18n.models;
export const priceFields = [
  ['input', labels.inputPrice], ['output', labels.outputPrice],
  ['cacheRead', labels.cacheRead], ['cacheWrite', labels.cacheWrite],
] as const;

export interface ModelFields<Value> {
  id: string;
  name: string;
  contextWindow: Value;
  maxTokens: Value;
  image: boolean;
  thinking: boolean;
  cost?: Partial<Record<typeof priceFields[number][0], Value>>;
}

export interface ModelCardData extends ModelFields<number> {
  enabled: boolean;
  unavailable?: boolean;
}

export interface ModelCardProps {
  model: ModelCardData;
  switchRef?: Ref<HTMLElement>;
  editRef?: Ref<HTMLButtonElement>;
  onEnabledChange?: (enabled: boolean) => void;
  onEdit?: () => void;
}

function capacity(value: number) {
  if (value >= 1_000_000) return labels.millions(Number((value / 1_000_000).toFixed(1)));
  if (value >= 1_000) return labels.thousands(Number((value / 1_000).toFixed(1)));
  return String(value);
}

export function ModelCard({ model, switchRef, editRef, onEnabledChange, onEdit }: ModelCardProps) {
  const name = model.name || model.id;
  const hasPrice = priceFields.some(([key]) => model.cost?.[key] != null);
  return (
    <Surface variant="card" role="article" aria-label={name}>
      <Stack gap="md">
        <Row align="start">
          <Stack grow gap="xs">
            <Heading level={3}>{name}</Heading>
            {name !== model.id && <Text variant="secondary">{model.id}</Text>}
          </Stack>
          {onEdit && (
            <Button ref={editRef} variant="ghost" icon="edit" aria-label={i18n.custom.configureModel(name)} onClick={onEdit} />
          )}
          <Switch ref={switchRef} aria-label={i18n.prompts.enable(name)} checked={model.enabled}
            disabled={!onEnabledChange} onCheckedChange={onEnabledChange} />
        </Row>
        <Row wrap gap="md">
          <Row gap="xs"><Icon name="fileText" size="sm" /><Text variant="secondary">{i18n.settings.text}</Text></Row>
          {model.image && <Row gap="xs"><Icon name="image" size="sm" /><Text variant="secondary">{i18n.settings.image}</Text></Row>}
          {model.thinking && <Row gap="xs"><Icon name="brain" size="sm" /><Text variant="secondary">{labels.reasoning}</Text></Row>}
          {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
        </Row>
      </Stack>
      <Stack gap="md">
        <Grid>
          <Row justify="between"><Text variant="secondary">{labels.context}</Text><Text variant="label">{capacity(model.contextWindow)}</Text></Row>
          <Row justify="between"><Text variant="secondary">{labels.maxOutput}</Text><Text variant="label">{capacity(model.maxTokens)}</Text></Row>
        </Grid>
        <Separator />
        {hasPrice && <Text variant="caption">{labels.priceUnit}</Text>}
        <Grid columns={4}>
          {priceFields.map(([key, label]) => {
            const value = model.cost?.[key];
            return (
              <Stack key={key} gap="xs" align="end">
                <Text variant="secondary">{label}</Text>
                <Text variant="label">{value == null ? i18n.ui.missing : labels.dollars(value)}</Text>
              </Stack>
            );
          })}
        </Grid>
      </Stack>
    </Surface>
  );
}
