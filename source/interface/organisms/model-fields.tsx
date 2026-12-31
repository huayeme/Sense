import { useId, type ReactNode } from 'react';
import { Badge } from '../atoms/badge.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { FormSection } from '../molecules/form-section.tsx';
import { SettingRow, type SettingRowProps } from '../molecules/setting-row.tsx';

const labels = i18n.models;

const identityFields = [['name', labels.name], ['id', labels.id]] as const;
const capabilityFields = [
  ['image', 'image', i18n.settings.image, labels.imageInput],
  ['thinking', 'brain', labels.reasoning, labels.thinkingCapability],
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
  levels?: readonly ThinkingLevel[];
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
      <Row gap="xs"><Icon name="fileText" size="sm" /><Text variant="secondary">{i18n.settings.text}</Text></Row>
      {capabilityFields.map(([key, icon, label]) => model[key] && (
        <Row key={key} gap="xs"><Icon name={icon} size="sm" /><Text variant="secondary">{label}</Text></Row>
      ))}
      {model.unavailable && <Badge tone="warning">{labels.unavailable}</Badge>}
    </Row>
  );
}

const levelNames = {
  off: i18n.chat.close, minimal: i18n.settings.minimal, low: i18n.chat.low, medium: i18n.chat.medium,
  high: i18n.chat.high, xhigh: i18n.chat.extraHigh, max: i18n.settings.maximum,
};

type ThinkingLevel = keyof typeof levelNames;
type PriceKey = typeof priceFields[number][0];
export type FieldKey = Exclude<keyof ModelFormValue, 'cost'> | PriceKey;

interface FieldGroupsProps {
  editing?: boolean;
  levels?: readonly ThinkingLevel[];
  render: (key: FieldKey, label: string, id: string) => ReactNode;
}

export function ModelFieldGroups({ levels, render, editing }: FieldGroupsProps) {
  const prefix = useId();
  function row(key: FieldKey, label: string, field: SettingRowProps['field']) {
    const id = `${prefix}-${key}`;
    return (
      <SettingRow key={key} field={field} label={label} htmlFor={editing ? id : undefined}>
        {render(key, label, id)}
      </SettingRow>
    );
  }
  return (
    <Stack gap="section">
      <Stack>{identityFields.map(([key, label]) => row(key, label, 'text'))}</Stack>
      <FormSection title={labels.capabilities}>
        <Stack gap="none">
          {capabilityFields.map(([key, , , label]) => row(key, label, 'choice'))}
          {!!levels?.length && (
            <SettingRow label={i18n.chat.thinking} field="choice">
              <Row wrap justify="end" gap="sm">
                {levels.map(level => <Text key={level}>{levelNames[level]}</Text>)}
              </Row>
            </SettingRow>
          )}
        </Stack>
      </FormSection>
      <FormSection title={labels.capacity} actions={<Text variant="secondary">{labels.tokens}</Text>}>
        <Stack>{capacityFields.map(([key, label]) => row(key, label, 'number'))}</Stack>
      </FormSection>
      <FormSection title={labels.prices} actions={<Text variant="secondary">{labels.priceUnit}</Text>}>
        <Stack>{priceFields.map(([key, label]) => row(key, label, 'number'))}</Stack>
      </FormSection>
    </Stack>
  );
}
