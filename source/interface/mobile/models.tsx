import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Model, ModelDraft, Provider, ProviderChange, Thinking } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, EmptyState, Grid, Icon, Input, NavigationRow, PasswordField, ProviderIcon, Row, SearchField,
  Select, Separator, Stack, Status, Surface, Switch, Text, Toggle } from '../ui.ts';
import { useScreen } from './screen.tsx';
import { encodeAvatar } from '../preferences.ts';
import { protocols } from '../features/protocols.ts';

const { models: labels, providers: p, custom: c, mobile: m, settings: s, chat } = i18n;
const levels: Record<Exclude<Thinking, 'auto'>, string> = {
  off: m.off, minimal: s.minimal, low: chat.low, medium: chat.medium, high: chat.high, xhigh: chat.extraHigh, max: s.maximum,
};
const capabilities = { thinking: s.thinking, image: s.image, classifier: m.classify };
const prices = { input: labels.inputPrice, output: labels.outputPrice, cacheRead: m.cacheInput, cacheWrite: m.cacheOutput };
const priceKeys = Object.keys(prices) as (keyof typeof prices)[];
const capabilityKeys = Object.keys(capabilities) as (keyof typeof capabilities)[];
// Presentation-only metadata not present in the provider API.
const logos = new Map<string, string>();
const classifiers = new Map<string, Set<string>>();

export function Logo({ provider }: { provider: string }) {
  const src = logos.get(provider);
  return src ? <Avatar src={src} size="sm" name={m.logo} decorative /> : <ProviderIcon provider={provider} />;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <Row justify="between" wrap gap="xs"><Text variant="secondary">{label}</Text><Text variant="label">{value}</Text></Row>;
}

function ModelCard({ provider, model }: { provider: Provider; model: Model }) {
  const { catalog, push, actions, confirm, syncCatalog, refresh, notify } = useScreen();
  const [busy, setBusy] = useState(false);
  const editable = provider.custom || model.manual;
  const disabled = busy || catalog.readOnly || !provider.connected;
  const name = model.name || model.id;
  const selected = model.selected ?? model.enabled;
  const features = { thinking: model.thinking, image: model.image, classifier: classifiers.get(provider.id)?.has(model.id) };
  const supported = capabilityKeys.filter(key => features[key]);
  const thinking = model.thinking ? model.levels ?? [] : [];
  async function toggle(enabled: boolean) {
    if (disabled) return;
    setBusy(true);
    try {
      await actions.changeProvider({ op: 'enable', provider: provider.id, modelId: model.id, enabled });
      syncCatalog(); refresh();
    } catch { notify(enabled ? labels.enableFailed : labels.disableFailed); }
    finally { setBusy(false); }
  }
  function remove() {
    const current = catalog.defaultModel;
    confirm({ title: c.deleteTitle(name), action: m.deleteModel, tone: 'danger', failure: labels.removeFailed,
      description: labels.removeDescription(provider.name, current?.provider === provider.id && current.id === model.id),
      async onConfirm() {
        await actions.changeProvider({ op: 'removeModel', provider: provider.id, modelId: model.id });
        classifiers.get(provider.id)?.delete(model.id);
        syncCatalog(); refresh();
      },
    });
  }
  return <Surface variant="group" role="article" aria-label={name}>
    <Stack gap="md">
      <Stack gap="xs">
        <Row justify="between" gap="xs">
          <Text>{name}</Text>
          <Row gap="xs">
            {editable && <>
              <Button variant="destructive" icon="trash" aria-label={m.deleteModel} disabled={disabled} onClick={remove} />
              <Button variant="ghost" icon="edit" aria-label={m.editModel} disabled={disabled}
                onClick={() => push(m.editModel, <ModelEditor provider={provider} model={model} />)} />
            </>}
            <Switch aria-label={i18n.prompts.enable(name)} checked={selected} disabled={disabled} onCheckedChange={toggle} />
          </Row>
        </Row>
        <Text variant="caption">{model.id}</Text>
      </Stack>
      {!!supported.length && <Row wrap gap="lg">{supported.map(key => <Row key={key} gap="xs">
        <Icon name={key === 'thinking' ? 'brain' : key === 'image' ? 'image' : 'layers'} size="xs" tone="muted" />
        <Text variant="secondary">{capabilities[key]}</Text>
      </Row>)}</Row>}
      {!!thinking.length && <Row aria-label={m.levels} wrap>{thinking.map(level => <Text key={level} variant="secondary">{levels[level]}</Text>)}</Row>}
      <Grid gap="lg">
        <Metric label={labels.context} value={String(model.contextWindow)} />
        <Metric label={labels.maxOutput} value={String(model.maxTokens)} />
      </Grid>
      <Separator />
      {model.cost && <Text variant="caption">{labels.priceUnit}</Text>}
      <Grid gap="lg">{priceKeys.map(key => {
        const amount = model.cost?.[key];
        return <Metric key={key} label={prices[key]} value={amount == null ? i18n.ui.missing : labels.dollars(amount)} />;
      })}</Grid>
    </Stack>
  </Surface>;
}

export function ModelList({ id }: { id: string }) {
  const { catalog } = useScreen();
  const [query, setQuery] = useState('');
  const provider = catalog.providers.find(entry => entry.id === id);
  const term = query.trim().toLowerCase();
  const visible = provider?.models.filter(item => `${item.name} ${item.id}`.toLowerCase().includes(term));
  return <>
    <SearchField aria-label={chat.searchModels} placeholder={chat.searchModels} clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />
    {provider && visible?.length ? visible.map(model => <ModelCard key={model.id} provider={provider} model={model} />)
      : <EmptyState title={term ? p.noMatches : p.noModels} />}
  </>;
}

let sequence = 0;
function fieldId() { return `setting-field-${++sequence}`; }
function newModel(model?: Model, provider?: string) {
  return {
    key: fieldId(), id: model?.id ?? '', name: model?.name ?? '',
    contextWindow: String(model?.contextWindow ?? ''), maxTokens: String(model?.maxTokens ?? ''),
    thinking: !!model?.thinking, image: !!model?.image, classifier: !!classifiers.get(provider ?? '')?.has(model?.id ?? ''),
    input: String(model?.cost?.input ?? ''), output: String(model?.cost?.output ?? ''),
    cacheRead: String(model?.cost?.cacheRead ?? ''), cacheWrite: String(model?.cost?.cacheWrite ?? ''),
  };
}
type Draft = ReturnType<typeof newModel>;
function parseDraft(draft: Draft, ids: Set<string>): ModelDraft {
  const id = draft.id.trim();
  if (!id) throw new Error(labels.idRequired);
  if (/\s/.test(id)) throw new Error(labels.idWhitespace);
  if (ids.has(id)) throw new Error(labels.duplicateId);
  ids.add(id);
  const contextWindow = Number(draft.contextWindow.trim() || 128000), maxTokens = Number(draft.maxTokens.trim() || 8192);
  if (![contextWindow, maxTokens].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error(labels.positiveInteger);
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const key of priceKeys) {
    const rate = Number(draft[key]);
    if (!Number.isFinite(rate) || rate < 0) throw new Error(labels.nonNegativeNumber);
    cost[key] = rate;
  }
  return { id, name: draft.name.trim() || id, contextWindow, maxTokens, image: draft.image, thinking: draft.thinking, cost };
}

function ModelFields({ draft, update, remove }: { draft: Draft; update(next: Draft): void; remove?: () => void }) {
  const input = (key: 'name' | 'id' | 'contextWindow' | 'maxTokens' | keyof typeof prices, label: string, placeholder?: string) =>
    <Input key={key} label={label} placeholder={placeholder} value={draft[key]}
      inputMode={key === 'name' || key === 'id' ? 'text' : priceKeys.some(k => k === key) ? 'decimal' : 'numeric'}
      onValueChange={value => update({ ...draft, [key]: value })} />;
  return <Stack gap="lg">
    {remove && <Row justify="end"><Button icon="trash" aria-label={labels.removeModel} variant="destructive" onClick={remove} /></Row>}
    {input('name', m.modelName, labels.nameHint)}
    {input('id', labels.id)}
    {input('contextWindow', m.context, '128000')}
    {input('maxTokens', labels.maxOutput, '8192')}
    <Grid columns={3} role="group" aria-label={labels.capabilities}>{capabilityKeys.map(key =>
      <Toggle key={key} label={capabilities[key]} pressed={draft[key]} onPressedChange={selected => update({ ...draft, [key]: selected })} />)}</Grid>
    <Stack><Text variant="label">{labels.pricing}</Text>
      <Grid gap="md">{priceKeys.map(key => input(key, prices[key], c.optionalKey))}</Grid>
    </Stack>
  </Stack>;
}

function SaveForm({ children, dirty, prepare, onSaved, disabled }: {
  children: ReactNode; dirty: boolean; prepare(): ProviderChange; onSaved(): void; disabled?: boolean;
}) {
  const screen = useScreen();
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  useLayoutEffect(() => { screen.guard.dirty = dirty; }, [screen, dirty]);
  async function save() {
    if (saving || disabled || screen.catalog.readOnly) return;
    let change: ProviderChange;
    try { change = prepare(); }
    catch (e) { setError(e instanceof Error ? e.message : i18n.errors.invalidInput); return; }
    screen.host.setAttribute('data-submitting', '');
    setSaving(true); setError('');
    try {
      await screen.actions.changeProvider(change);
      onSaved(); screen.syncCatalog(); screen.refresh();
      await screen.back();
    } catch { setError(change.op === 'save' ? p.saveFailed : labels.editFailed); }
    finally { screen.host.removeAttribute('data-submitting'); setSaving(false); }
  }
  return <>
    <div inert={saving || screen.catalog.readOnly}><Stack gap="section">{children}</Stack></div>
    {error && <Status tone="error">{error}</Status>}
    <Button large variant="primary" disabled={disabled || screen.catalog.readOnly} loading={saving} onClick={save}>{i18n.prompts.save}</Button>
  </>;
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
  const current = catalog.providers.find(item => item.id === provider.id);
  return <SaveForm disabled={!current?.connected} dirty={JSON.stringify(draft) !== JSON.stringify(original)} prepare={() => {
    const ids = new Set(current?.models.filter(item => item.id !== model.id).map(item => item.id));
    return { op: 'models', provider: provider.id, previousId: model.id, models: [parseDraft(draft, ids)] };
  }} onSaved={() => recordCapabilities(provider.id, [draft], model.id)}>
    <Surface variant="group"><ModelFields draft={draft} update={update} /></Surface>
  </SaveForm>;
}

function AddRow({ title, label, add, disabled }: { title: string; label: string; add(): void; disabled?: boolean }) {
  return <Row justify="between"><Text>{title}</Text><Button icon="plus" aria-label={label} disabled={disabled} onClick={add}>{i18n.ui.add}</Button></Row>;
}

export function CustomProvider({ id }: { id?: string }) {
  const { catalog, push, pickImage, notify } = useScreen();
  const current = catalog.providers.find(item => item.id === id);
  const [name, setName] = useState(current?.name ?? '');
  const [url, setUrl] = useState(current?.baseUrl ?? '');
  const [protocol, setProtocol] = useState(current?.protocol ?? protocols[0].value);
  const [secret, setSecret] = useState('');
  const [logo, setLogo] = useState(id ? logos.get(id) : undefined);
  const [headers, setHeaders] = useState<{ id: string; key: string; value: string }[]>([]);
  const [models, setModels] = useState<Draft[]>(() => current ? [] : [newModel()]);
  const [replace, setReplace] = useState(false);
  const changedEndpoint = current && (protocol !== current.protocol || url !== current.baseUrl);
  const original = useRef({ name, url, protocol, models, logo });
  const dirty = !!secret || !!headers.length || replace || original.current.name !== name || original.current.url !== url ||
    original.current.protocol !== protocol || original.current.logo !== logo || JSON.stringify(models) !== JSON.stringify(original.current.models);
  const names = new Set(catalog.providers.map(item => item.name));
  let fallback = m.custom;
  for (let i = 2; names.has(fallback); i++) fallback = `${m.custom} ${i}`;
  const providerName = name.trim() || fallback;
  const focus = (key: string) => requestAnimationFrame(() => document.getElementById(key)?.querySelector('input')?.focus());
  const headerNames = current?.headerNames ?? [];
  function prepare(): ProviderChange {
    const baseUrl = url.trim();
    if (!baseUrl) throw new Error(c.endpointRequired);
    if (!URL.canParse(baseUrl) || !['http:', 'https:'].includes(new URL(baseUrl).protocol)) throw new Error(c.invalidEndpoint);
    if (headers.length && headerNames.length && !replace) throw new Error(p.replaceHeaders);
    const keys = new Set<string>();
    for (const entry of headers) {
      const key = entry.key.trim().toLowerCase();
      if (!key) throw new Error(p.nameRequired);
      if (keys.has(key)) throw new Error(p.duplicateHeader);
      keys.add(key);
      if (!entry.value.trim()) throw new Error(p.valueRequired);
    }
    const ids = new Set(current?.models.map(model => model.id));
    const additions = models.map(model => parseDraft(model, ids));
    return { op: 'save', provider: id, name: providerName, baseUrl, protocol, key: secret.trim() || undefined,
      headers: replace || headers.length ? headers.map(({ key, value }) => ({ key, value })) : undefined,
      models: additions.length ? [...(current?.models ?? []), ...additions] : undefined };
  }
  return <SaveForm dirty={dirty} disabled={!!id && !current} prepare={prepare} onSaved={() => {
    const savedId = id ?? catalog.providers.find(item => item.custom && item.name === providerName)?.id;
    if (savedId) {
      if (logo) logos.set(savedId, logo); else logos.delete(savedId);
      recordCapabilities(savedId, models);
    }
  }}>
    <Surface variant="group">
      <Stack gap="lg">
        <Row justify="between" wrap><Text>{m.logo}</Text><Row wrap>
          {logo ? <Avatar name={m.logo} src={logo} /> : <ProviderIcon provider="custom" />}
          <Button onClick={() => pickImage(async file => {
            const data = await encodeAvatar(file).catch(() => null);
            if (data) setLogo(`data:image/webp;base64,${data}`); else notify(s.invalidAvatar);
          })}>{m.pickLogo}</Button>
          {logo && <Button variant="destructive" icon="trash" aria-label={i18n.ui.remove(m.logo)} onClick={() => setLogo(undefined)} />}
        </Row></Row>
        <Input label={c.providerName} value={name} onValueChange={setName} placeholder={fallback} />
      </Stack>
    </Surface>
    <Surface variant="group"><Stack gap="lg">
      <Input type="url" label={c.endpoint} value={url} onValueChange={setUrl} />
      <Select label={c.protocol} options={protocols} value={protocol} onValueChange={v => v && setProtocol(v)} />
      <PasswordField label={p.apiKey} autoComplete="off" value={secret} onValueChange={setSecret} toggleLabel={i18n.ui.showPassword}
        placeholder={current?.hasKey && !changedEndpoint ? p.configuredKey : c.optionalKey} />
      {changedEndpoint && <Status>{p.credentialsScope}</Status>}
    </Stack></Surface>
    <Surface variant="group">
      <AddRow title={p.headers} label={p.addRow} add={() => {
        const key = fieldId();
        setHeaders([...headers, { id: key, key: '', value: '' }]); focus(key);
      }} />
      {!!headerNames.length && <Stack><Text variant="secondary">{p.keptHeaders(headerNames.join(i18n.ui.listSeparator))}</Text>
        <Switch label={p.replaceHeaders} checked={replace} onCheckedChange={setReplace} />
      </Stack>}
      {headers.map(entry => {
        const edit = (patch: Partial<typeof entry>) => setHeaders(headers.map(item => item === entry ? { ...item, ...patch } : item));
        return <div key={entry.id} id={entry.id}><Stack gap="md">
          <Row><Stack grow><Input aria-label={p.headerName} placeholder={p.headerName} value={entry.key} onValueChange={key => edit({ key })} /></Stack>
            <Button icon="trash" variant="destructive" aria-label={p.removeHeader} onClick={() => setHeaders(headers.filter(item => item !== entry))} />
          </Row>
          <PasswordField aria-label={p.headerValue} placeholder={p.headerValue} autoComplete="off" toggleLabel={i18n.ui.showPassword}
            value={entry.value} onValueChange={value => edit({ value })} />
        </Stack></div>;
      })}
    </Surface>
    <Surface variant="group">
      <AddRow title={c.list} label={p.addModel} disabled={!!current && !current.connected} add={() => {
        const next = newModel(); setModels([...models, next]); focus(next.key);
      }} />
      {current && <NavigationRow label={p.allModels} icon="cpu" onClick={() => push(c.list, <ModelList id={current.id} />)} />}
      {models.map(draft => <div key={draft.key} id={draft.key}><ModelFields draft={draft}
        update={next => setModels(models.map(item => item === draft ? next : item))}
        remove={current || models.length > 1 ? () => setModels(models.filter(item => item !== draft)) : undefined} /></div>)}
    </Surface>
  </SaveForm>;
}
