import { Icon } from '../atoms/icon.tsx';
import { Input } from '../atoms/input.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';
import { Toggle } from '../atoms/toggle.tsx';
import { i18n } from '../i18n/index.ts';
import {
  capabilityFields, capacityFields, identityFields, ModelFieldGroups, type ModelFormValue, priceFields,
} from './model-fields.tsx';

export interface ModelEditFormProps {
  id: string;
  value: ModelFormValue;
  onValueChange: (value: ModelFormValue) => void;
  onSave: (value: ModelFormValue) => void;
  loading?: boolean;
}

export function ModelEditForm({ id, value, onValueChange, onSave, loading }: ModelEditFormProps) {
  const update = (patch: Partial<ModelFormValue>) => onValueChange({ ...value, ...patch });
  return (
    <form id={id} onSubmit={event => {
      event.preventDefault();
      if (!loading && value.id.trim()) onSave(value);
    }}>
      <ModelFieldGroups
        identity={
          <Stack gap="md">
            {identityFields.map(([key, label]) => (
              <Input key={key} label={label} required={key === 'id'} placeholder={key === 'name' ? i18n.models.nameHint : undefined}
                value={value[key]} readOnly={loading} onValueChange={text => update({ [key]: text })} />
            ))}
          </Stack>
        }
        capabilities={
          <Row wrap role="group" aria-label={i18n.models.capabilities}>
            {capabilityFields.map(([key, icon, label]) => key === 'text' ? (
              <Row key={key} gap="xs"><Icon name={icon} size="sm" /><Text variant="secondary">{label}</Text></Row>
            ) : (
              <Toggle key={key} icon={icon} label={label} pressed={value[key]} disabled={loading}
                onPressedChange={pressed => update({ [key]: pressed })} />
            ))}
          </Row>
        }
        capacity={capacityFields.map(([key, label]) => (
          <Input key={key} label={label} inputMode="numeric" value={value[key]} readOnly={loading}
            onValueChange={amount => update({ [key]: amount })} />
        ))}
        prices={priceFields.map(([key, label]) => (
          <Input key={key} label={label} inputMode="decimal" placeholder={i18n.ui.missing}
            value={value.cost?.[key] ?? ''} readOnly={loading}
            onValueChange={amount => update({ cost: { ...value.cost, [key]: amount } })} />
        ))}
      />
    </form>
  );
}
