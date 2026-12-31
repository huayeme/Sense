import { Badge } from '../atoms/badge.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import {
  capacityFields, displayPrice, ModelCapabilities, type ModelData, ModelFieldGroups, ModelIdentity, priceFields,
} from './model-fields.tsx';

export interface ModelDetailProps {
  model: ModelData;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap="xs">
      <Text variant="secondary">{label}</Text>
      <Text variant="label">{value}</Text>
    </Stack>
  );
}

export function ModelDetail({ model }: ModelDetailProps) {
  return (
    <ModelFieldGroups
      identity={
        <Row>
          <ModelIdentity model={model} />
          <Badge>{model.enabled ? i18n.providers.connectedModels : i18n.providers.otherModels}</Badge>
        </Row>
      }
      capabilities={<ModelCapabilities model={model} />}
      capacity={capacityFields.map(([key, label]) => (
        <Metric key={key} label={label} value={model[key].toLocaleString(i18n.app.locale)} />
      ))}
      prices={priceFields.map(([key, label]) => (
        <Metric key={key} label={label} value={displayPrice(model.cost?.[key])} />
      ))}
    />
  );
}
