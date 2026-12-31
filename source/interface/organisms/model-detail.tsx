import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { type FieldKey, type ModelData, ModelFieldGroups } from './model-fields.tsx';

export interface ModelDetailProps {
  model: ModelData;
}

function displayValue(model: ModelData, key: FieldKey) {
  switch (key) {
    case 'name': return model.name || model.id;
    case 'id': return model.id;
    case 'image':
    case 'thinking': return model[key] ? i18n.models.supported : i18n.models.unsupported;
    case 'contextWindow':
    case 'maxTokens': return model[key].toLocaleString(i18n.app.locale);
    default: return model.cost?.[key]?.toString() ?? i18n.ui.missing;
  }
}

export function ModelDetail({ model }: ModelDetailProps) {
  return (
    <ModelFieldGroups levels={model.thinking ? model.levels : undefined}
      render={key => <Text>{displayValue(model, key)}</Text>} />
  );
}
