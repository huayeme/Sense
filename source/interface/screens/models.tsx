import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Model, Provider, ProviderChange, Thinking } from '../index.ts';
import { capabilityFields, priceFields, type ModelPrices, type ModelSpec } from '../model-fields.ts';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, FilePicker, Grid, Input, ModelList, NavigationRow, PasswordField, Row,
  Select, SettingRow, Stack, Status, Surface, Switch, Text, Toggle } from '../ui.ts';
import { useScreen } from './screen.tsx';
import { encodeAvatar } from '../preferences.ts';
import { protocols } from '../features/protocols.ts';

const { models: labels, providers: p, custom: c, settings: s, chat } = i18n;
const levels: Record<Exclude<Thinking, 'auto'>, string> = {
  off: s.off, minimal: s.minimal, low: chat.low, medium: chat.medium, high: chat.high, xhigh: chat.extraHigh, max: s.maximum,
};
// Presentation-only metadata not present in the provider API.
const logos = new Map<string, string>();
const classifiers = new Map<string, Set<string>>();

export function providerLogo(id: string) {
  return logos.get(id);
}

export function ProviderModels({ id }: { id: string }) {
  const { catalog, push, actions, confirm, syncCatalog, refresh, notify } = useScreen();
  const provider = catalog.providers.find(entry => entry.id === id);
  const readOnly = catalog.readOnly || !provider?.connected;
  const models = provider?.models ?? [];
  const classified = classifiers.get(id);
  async function toggle(modelId: string, enabled: boolean) {
    if (readOnly) return;
    try {
      await actions.changeProvider({ op: 'enable', provider: id, modelId, enabled });
      syncCatalog(); refresh();
    } catch { notify(enabled ? labels.enableFailed : labels.disableFailed); }
  }
  const editable = (model: Model) => !!(provider?.custom || model.manual);
  function editableModel(modelId: string) {
    return models.find(model => model.id === modelId && editable(model));
  }
  function edit(modelId: string) {
    const model = editableModel(modelId);
    if (!readOnly && provider && model) push(labels.edit, <ModelEditor provider={provider} model={model} />);
  }
  function remove(modelId: string) {
    const model = editableModel(modelId);
    if (readOnly || !provider || !model) return;
    const current = catalog.defaultModel;
    confirm({ title: c.deleteTitle(model.name || model.id), action: labels.delete, tone: 'danger', failure: labels.removeFailed,
      description: labels.removeDescription(provider.name, current?.provider === id && current.id === modelId),
      async onConfirm() {
        await actions.changeProvider({ op: 'removeModel', provider: id, modelId });
        classifiers.get(id)?.delete(modelId);
        syncCatalog(); refresh();
      },
    });
  }
  return <ModelList filterable={false} readOnly={readOnly} onEnabledChange={toggle} onEdit={edit} onDelete={remove}
    models={models.map(model => ({
      ...model, enabled: model.selected ?? model.enabled, editable: editable(model),
      classifier: classified?.has(model.id), levels: model.thinking ? model.levels?.map(level => levels[level]) : undefined,
    }))} />;
}

let sequence = 0;
function fieldId() { return `setting-field-${++sequence}`; }
function newModel(model?: Model, provider?: string) {
  const cost: ModelPrices<string> = {};
  for (const { key } of priceFields) cost[key] = String(model?.cost?.[key] ?? '');
  return {
    key: fieldId(), id: model?.id ?? '', name: model?.name ?? '',
    contextWindow: String(model?.contextWindow ?? ''), maxTokens: String(model?.maxTokens ?? ''),
    thinking: !!model?.thinking, image: !!model?.image, classifier: !!classifiers.get(provider ?? '')?.has(model?.id ?? ''),
    cost,
  };
}
type Draft = ReturnType<typeof newModel>;
class FieldValidationError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

type FieldErrorState = { field: string; message: string } | null;

function parseDraft(draft: Draft, ids: Set<string>): ModelSpec {
  const id = draft.id.trim();
  if (!id) throw new FieldValidationError(`${draft.key}:id`, labels.idRequired);
  if (/\s/.test(id)) throw new FieldValidationError(`${draft.key}:id`, labels.idWhitespace);
  if (ids.has(id)) throw new FieldValidationError(`${draft.key}:id`, labels.duplicateId);
  ids.add(id);
  const contextWindow = Number(draft.contextWindow.trim() || 128000);
  if (!Number.isSafeInteger(contextWindow) || contextWindow <= 0) {
    throw new FieldValidationError(`${draft.key}:contextWindow`, labels.positiveInteger);
  }
  const maxTokens = Number(draft.maxTokens.trim() || 8192);
  if (!Number.isSafeInteger(maxTokens) || maxTokens <= 0) {
    throw new FieldValidationError(`${draft.key}:maxTokens`, labels.positiveInteger);
  }
  const cost: ModelPrices = {};
  for (const { key } of priceFields) {
    const text = draft.cost[key]?.trim();
    if (!text) continue;
    const rate = Number(text);
    if (!Number.isFinite(rate) || rate < 0) throw new FieldValidationError(`${draft.key}:cost:${key}`, labels.nonNegativeNumber);
    cost[key] = rate;
  }
  return { id, name: draft.name.trim() || id, contextWindow, maxTokens, image: draft.image, thinking: draft.thinking, cost };
}

function ModelFields({ draft, update, title, remove, fieldError, clearError }: {
  draft: Draft; update(next: Draft): void; title?: string; remove?: () => void;
  fieldError?: FieldErrorState; clearError?: (field: string) => void;
}) {
  const errorFor = (field: string) => fieldError?.field === field ? fieldError.message : undefined;
  const input = (key: 'name' | 'id' | 'contextWindow' | 'maxTokens', label: string, placeholder?: string) => {
    const fid = `${draft.key}:${key}`;
    return <SettingRow key={key} label={label} field="wide">
      <Input id={fid} aria-label={label} placeholder={placeholder} value={draft[key]} error={errorFor(fid)}
        inputMode={key === 'name' || key === 'id' ? 'text' : 'numeric'}
        onValueChange={value => { clearError?.(fid); update({ ...draft, [key]: value }); }} />
    </SettingRow>;
  };
  return <>
    {remove && <Row justify="between">
      <Text variant="secondary">{title}</Text>
      <Button icon="trash" aria-label={labels.removeModel} variant="destructive" onClick={remove} />
    </Row>}
    {input('name', labels.name, labels.nameHint)}
    {input('id', labels.id)}
    {input('contextWindow', labels.contextWindow, '128000')}
    {input('maxTokens', labels.maxOutput, '8192')}
    <SettingRow label={labels.capabilities} field="wide">
      <Grid columns={capabilityFields.length} role="group" aria-label={labels.capabilities}>{capabilityFields.map(({ key, label }) =>
        <Toggle key={key} label={label} pressed={draft[key]} onPressedChange={selected => update({ ...draft, [key]: selected })} />)}</Grid>
    </SettingRow>
    {priceFields.map(({ key, label }) => {
      const title = labels.priceLabel(label);
      const fid = `${draft.key}:cost:${key}`;
      return <SettingRow key={key} label={title} field="unit">
        <Input id={fid} aria-label={title} suffix={labels.priceUnitShort} align="end" placeholder={c.optionalKey} inputMode="decimal"
          error={errorFor(fid)} value={draft.cost[key] ?? ''}
          onValueChange={value => { clearError?.(fid); update({ ...draft, cost: { ...draft.cost, [key]: value } }); }} />
      </SettingRow>;
    })}
  </>;
}

function focusField(field: string, scroll = true) {
  requestAnimationFrame(() => {
    const el = document.getElementById(field);
    if (!el) return;
    const target = el.matches('input, [role="switch"], button')
      ? el
      : el.querySelector<HTMLElement>('input:not([aria-hidden="true"]):not([tabindex="-1"])')
        ?? el.querySelector<HTMLElement>('[role="switch"], button');
    if (scroll) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      (target ?? el).scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    }
    target?.focus({ preventScroll: scroll });
  });
}

function SaveForm({ children, dirty, prepare, onSaved, disabled, onFieldError }: {
  children: ReactNode; dirty: boolean; prepare(): ProviderChange; onSaved(): void; disabled?: boolean;
  onFieldError?: (error: FieldErrorState) => void;
}) {
  const screen = useScreen();
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  useLayoutEffect(() => { screen.guard.dirty = dirty; }, [screen, dirty]);
  async function save() {
    if (saving || disabled || screen.catalog.readOnly) return;
    let change: ProviderChange;
    try {
      change = prepare();
      onFieldError?.(null);
      setError('');
    } catch (e) {
      if (e instanceof FieldValidationError) {
        onFieldError?.({ field: e.field, message: e.message });
        setError('');
        focusField(e.field);
        return;
      }
      onFieldError?.(null);
      setError(e instanceof Error ? e.message : i18n.errors.invalidInput);
      return;
    }
    screen.host.setAttribute('data-submitting', '');
    setSaving(true); setError('');
    try {
      await screen.actions.changeProvider(change);
      onSaved(); screen.syncCatalog(); screen.refresh();
      await screen.back();
    } catch { setError(change.op === 'save' ? p.saveFailed : labels.editFailed); }
    finally { screen.host.removeAttribute('data-submitting'); setSaving(false); }
  }
  return <Stack gap="section">
    <div inert={saving || screen.catalog.readOnly}><Stack gap="section">{children}</Stack></div>
    <Row justify={error ? 'between' : 'end'} wrap gap="md">
      {error && <Status tone="error">{error}</Status>}
      <Button variant="primary" disabled={disabled || screen.catalog.readOnly} loading={saving} onClick={save}>{i18n.prompts.save}</Button>
    </Row>
  </Stack>;
}
function recordCapabilities(id: string, items: Draft[], previous?: string) {
  const set = classifiers.get(id) ?? new Set<string>();
  if (previous) set.delete(previous);
  for (const item of items) if (item.classifier) set.add(item.id.trim());
  classifiers.set(id, set);
}
function ModelEditor({ provider, model }: { provider: Provider; model: Model }) {
  const { catalog } = useScreen();
  const [original] = useState(() => newModel(model, provider.id));
  const [draft, update] = useState(original);
  const [fieldError, setFieldError] = useState<FieldErrorState>(null);
  const clearError = (field: string) => setFieldError(cur => cur?.field === field ? null : cur);
  const current = catalog.providers.find(item => item.id === provider.id);
  return <SaveForm disabled={!current?.connected} dirty={JSON.stringify(draft) !== JSON.stringify(original)}
    onFieldError={setFieldError} prepare={() => {
      const ids = new Set(current?.models.filter(item => item.id !== model.id).map(item => item.id));
      return { op: 'models', provider: provider.id, previousId: model.id, models: [parseDraft(draft, ids)] };
    }} onSaved={() => recordCapabilities(provider.id, [draft], model.id)}>
    <Surface variant="group"><ModelFields draft={draft} update={update} fieldError={fieldError} clearError={clearError} /></Surface>
  </SaveForm>;
}

function SectionHeader({ title, label, add, disabled }: { title: string; label: string; add(): void; disabled?: boolean }) {
  return <Row justify="between"><Text variant="secondary">{title}</Text><Button icon="plus" aria-label={label} disabled={disabled} onClick={add}>{i18n.ui.add}</Button></Row>;
}

export function CustomProvider({ id }: { id?: string }) {
  const { catalog, push, notify } = useScreen();
  const current = catalog.providers.find(item => item.id === id);
  const [name, setName] = useState(current?.name ?? '');
  const [url, setUrl] = useState(current?.baseUrl ?? '');
  const [protocol, setProtocol] = useState(current?.protocol ?? protocols[0].value);
  const [secret, setSecret] = useState('');
  const [logo, setLogo] = useState(id ? logos.get(id) : undefined);
  const [headers, setHeaders] = useState<{ id: string; key: string; value: string }[]>([]);
  const [models, setModels] = useState<Draft[]>(() => current ? [] : [newModel()]);
  const [replace, setReplace] = useState(false);
  const [fieldError, setFieldError] = useState<FieldErrorState>(null);
  const clearError = (field: string) => setFieldError(cur => cur?.field === field ? null : cur);
  const errorFor = (field: string) => fieldError?.field === field ? fieldError.message : undefined;
  const endpointId = useRef(fieldId()).current;
  const replaceId = useRef(fieldId()).current;
  const changedEndpoint = current && (protocol !== current.protocol || url !== current.baseUrl);
  const original = useRef({ name, url, protocol, models, logo });
  const dirty = !!secret || !!headers.length || replace || original.current.name !== name || original.current.url !== url ||
    original.current.protocol !== protocol || original.current.logo !== logo || JSON.stringify(models) !== JSON.stringify(original.current.models);
  const names = new Set(catalog.providers.map(item => item.name));
  let fallback = p.custom;
  for (let i = 2; names.has(fallback); i++) fallback = `${p.custom} ${i}`;
  const providerName = name.trim() || fallback;
  const headerNames = current?.headerNames ?? [];
  function prepare(): ProviderChange {
    const baseUrl = url.trim();
    if (!baseUrl) throw new FieldValidationError(endpointId, c.endpointRequired);
    if (!URL.canParse(baseUrl) || !['http:', 'https:'].includes(new URL(baseUrl).protocol)) {
      throw new FieldValidationError(endpointId, c.invalidEndpoint);
    }
    if (headers.length && headerNames.length && !replace) throw new FieldValidationError(replaceId, p.replaceHeaders);
    const keys = new Set<string>();
    for (const entry of headers) {
      const key = entry.key.trim().toLowerCase();
      if (!key) throw new FieldValidationError(`${entry.id}:key`, p.nameRequired);
      if (keys.has(key)) throw new FieldValidationError(`${entry.id}:key`, p.duplicateHeader);
      keys.add(key);
      if (!entry.value.trim()) throw new FieldValidationError(`${entry.id}:value`, p.valueRequired);
    }
    const ids = new Set(current?.models.map(model => model.id));
    const additions = models.map(model => parseDraft(model, ids));
    return { op: 'save', provider: id, name: providerName, baseUrl, protocol, key: secret.trim() || undefined,
      headers: replace || headers.length ? headers.map(({ key, value }) => ({ key, value })) : undefined,
      models: additions.length ? [...(current?.models ?? []), ...additions] : undefined };
  }
  return <SaveForm dirty={dirty} disabled={!!id && !current} onFieldError={setFieldError} prepare={prepare} onSaved={() => {
    const savedId = id ?? catalog.providers.find(item => item.custom && item.name === providerName)?.id;
    if (savedId) {
      if (logo) logos.set(savedId, logo); else logos.delete(savedId);
      recordCapabilities(savedId, models);
    }
  }}>
    <Stack>
      <Text variant="secondary">{p.connection}</Text>
      <Surface variant="group">
        <SettingRow label={p.logo} compact>
          <Row wrap justify="end">
            <Avatar name={p.logo} src={logo} icon="server" />
            <FilePicker label={p.pickLogo} onFiles={async ([file]) => {
              const data = await encodeAvatar(file).catch(() => null);
              if (data) setLogo(`data:image/webp;base64,${data}`); else notify(s.invalidAvatar);
            }}>
              {open => <Button onClick={() => open('image/*')}>{p.pickLogo}</Button>}
            </FilePicker>
            {logo && <Button variant="destructive" icon="trash" aria-label={i18n.ui.remove(p.logo)} onClick={() => setLogo(undefined)} />}
          </Row>
        </SettingRow>
        <SettingRow label={c.providerName} field="wide">
          <Input aria-label={c.providerName} value={name} onValueChange={setName} placeholder={fallback} />
        </SettingRow>
        <SettingRow label={c.protocol} field="wide">
          <Select aria-label={c.protocol} options={protocols} value={protocol} onValueChange={v => v && setProtocol(v)} />
        </SettingRow>
        <SettingRow label={c.endpoint} field="wide">
          <Input id={endpointId} type="url" aria-label={c.endpoint} value={url} error={errorFor(endpointId)}
            onValueChange={next => { clearError(endpointId); setUrl(next); }} placeholder="https://api.example.com/v1" />
        </SettingRow>
        <SettingRow label={p.apiKey} field="wide" description={changedEndpoint ? p.credentialsScope : undefined}>
          <PasswordField aria-label={p.apiKey} autoComplete="off" value={secret} onValueChange={setSecret} toggleLabel={i18n.ui.showPassword}
            placeholder={current?.hasKey && !changedEndpoint ? p.configuredKey : c.optionalKey} />
        </SettingRow>
      </Surface>
    </Stack>
    <Stack gap="md">
      <SectionHeader title={p.headers} label={p.addRow} add={() => {
        const key = fieldId();
        setHeaders([...headers, { id: key, key: '', value: '' }]); focusField(key, false);
      }} />
      {(!!headerNames.length || !!headers.length) && <Surface variant="group">
        {!!headerNames.length && <Stack id={replaceId}><Text variant="secondary">{p.keptHeaders(headerNames.join(i18n.ui.listSeparator))}</Text>
          <Switch label={p.replaceHeaders} checked={replace} onCheckedChange={v => { clearError(replaceId); setReplace(v); }} />
          {errorFor(replaceId) && <Status tone="error">{errorFor(replaceId)!}</Status>}
        </Stack>}
        {headers.map(entry => {
          const edit = (patch: Partial<typeof entry>) => setHeaders(headers.map(item => item === entry ? { ...item, ...patch } : item));
          const keyId = `${entry.id}:key`, valueId = `${entry.id}:value`;
          return <div key={entry.id} id={entry.id}>
            <Row align="start" gap="sm">
              <Grid columns="pair" gap="sm">
                <Input id={keyId} aria-label={p.headerName} placeholder={p.headerName} value={entry.key} error={errorFor(keyId)}
                  onValueChange={key => { clearError(keyId); edit({ key }); }} />
                <PasswordField id={valueId} aria-label={p.headerValue} placeholder={p.headerValue} autoComplete="off" toggleLabel={i18n.ui.showPassword}
                  value={entry.value} error={errorFor(valueId)} onValueChange={value => { clearError(valueId); edit({ value }); }} />
              </Grid>
              <Button icon="trash" variant="destructive" aria-label={p.removeHeader} onClick={() => setHeaders(headers.filter(item => item !== entry))} />
            </Row>
          </div>;
        })}
      </Surface>}
    </Stack>
    <Stack gap="md">
      <SectionHeader title={c.list} label={p.addModel} disabled={!!current && !current.connected} add={() => {
        const next = newModel(); setModels([...models, next]); focusField(next.key, false);
      }} />
      {current && <Surface variant="group"><NavigationRow grouped label={p.allModels} icon="cpu" onClick={() => push(c.list, <ProviderModels id={current.id} />)} /></Surface>}
      {models.map((draft, index) => <Surface variant="group" key={draft.key} id={draft.key}><ModelFields draft={draft}
        fieldError={fieldError} clearError={clearError}
        title={draft.name.trim() || draft.id.trim() || (models.length > 1 ? `${labels.info} ${index + 1}` : labels.info)}
        update={next => setModels(models.map(item => item === draft ? next : item))}
        remove={current || models.length > 1 ? () => setModels(models.filter(item => item !== draft)) : undefined} /></Surface>)}
    </Stack>
  </SaveForm>;
}
