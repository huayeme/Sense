import type { Ref } from 'react';
import { Grid, Row, Stack } from '../atoms/layout.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Switch } from '../atoms/switch.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { capacityFields, displayPrice, ModelCapabilities, type ModelData, ModelIdentity, priceFields } from './model-fields.tsx';

export interface ModelCardProps {
  model: ModelData;
  switchRef?: Ref<HTMLElement>;
  openRef?: Ref<HTMLButtonElement>;
  onEnabledChange?: (enabled: boolean) => void;
  onOpen?: () => void;
}

function capacity(value: number) {
  if (value >= 1_000_000) return i18n.models.millions(Number((value / 1_000_000).toFixed(1)));
  if (value >= 1_000) return i18n.models.thousands(Number((value / 1_000).toFixed(1)));
  return String(value);
}

export function ModelCard({ model, switchRef, openRef, onEnabledChange, onOpen }: ModelCardProps) {
  const name = model.name || model.id;
  const hasPrice = priceFields.some(([key]) => model.cost?.[key] != null);
  return (
    <Surface variant="card" role="article" aria-label={name}
      action={onOpen && { label: i18n.models.openDetail(name), onClick: onOpen, ref: openRef }}>
      <Stack gap="md">
        <Row>
          <ModelIdentity model={model} />
          <Switch ref={switchRef} aria-label={i18n.prompts.enable(name)} checked={model.enabled}
            disabled={!onEnabledChange} onCheckedChange={onEnabledChange} />
        </Row>
        <ModelCapabilities model={model} />
      </Stack>
      <Stack gap="md">
        <Grid>
          {capacityFields.map(([key, , label]) => (
            <Row key={key} justify="between">
              <Text variant="secondary">{label}</Text><Text variant="label">{capacity(model[key])}</Text>
            </Row>
          ))}
        </Grid>
        <Separator />
        {hasPrice && <Text variant="caption">{i18n.models.priceUnit}</Text>}
        <Grid columns={4}>
          {priceFields.map(([key, label]) => (
            <Stack key={key} gap="xs" align="end">
              <Text variant="secondary">{label}</Text>
              <Text variant="label">{displayPrice(model.cost?.[key])}</Text>
            </Stack>
          ))}
        </Grid>
      </Stack>
    </Surface>
  );
}
