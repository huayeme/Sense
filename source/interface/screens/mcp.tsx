import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormGuard } from './navigation.tsx';
import type { Actions, LoginEvent, McpChange, McpCommand, McpList } from '../index.ts';
import { showToast, type openConfirmDialog } from './feedback.tsx';
import { useFieldErrors } from './screen.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, Code, EmptyState, FormActions, FormSection, Input, Link, Row, SegmentedControl, Select,
  SettingRow, Stack, Status, Surface, Switch, Textarea } from '../ui.ts';

const { mcp: text, chat } = i18n;
const modes = Object.entries(text.modes).map(([value, label]) => ({ value, label }));
const transports = [{ value: 'stdio', label: 'Stdio' }, { value: 'http', label: 'HTTP' }] as const;

function ServerForm({ save, cancel, busy, guard, configured }: {
  save(change: McpChange): Promise<void>; cancel(): void; busy: boolean; guard: FormGuard;
  configured: ReadonlyMap<string, McpList['servers'][number]>;
}) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'stdio' | 'http'>('stdio');
  const [address, setAddress] = useState('');
  const [options, setOptions] = useState('');
  const [error, fail] = useState<{ field: 'name' | 'address' | 'options' | 'form'; message: string }>();
  function edited(field: 'name' | 'address' | 'options', required?: string) {
    if (required) fail({ field, message: required });
    else if (error?.field === field || error?.field === 'form') fail(undefined);
  }
  const stdio = mode === 'stdio';
  const disabled = !name.trim() || !address.trim();
  const dirty = !!(name || address || options || !stdio);
  useLayoutEffect(() => {
    guard.dirty = dirty;
    return () => { guard.dirty = false; };
  }, [guard, dirty]);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  async function submit() {
    if (busy || disabled) return;
    fail(undefined);
    let config: unknown;
    try { config = JSON.parse(options.trim() || '{}'); }
    catch { return fail({ field: 'options', message: text.invalidJson }); }
    if (!config || typeof config !== 'object' || Array.isArray(config)) return fail({ field: 'options', message: text.objectRequired });
    if ('url' in config || 'command' in config || 'type' in config) return fail({ field: 'options', message: text.reserved });
    try { await save({ action: 'add', name: name.trim(), value: { ...config, [stdio ? 'command' : 'url']: address.trim() } }); }
    catch (cause) {
      if (!(cause instanceof Error && cause.message === 'INVALID_INPUT')) return fail({ field: 'form', message: text.saveFailed });
      if (configured.has(name.trim())) return fail({ field: 'name', message: text.duplicate });
      if (!stdio && !URL.canParse(address.trim())) return fail({ field: 'address', message: text.invalidUrl });
      fail({ field: 'form', message: text.invalid });
    }
  }
  return <Stack measure="form"><Surface variant="group"><form onSubmit={event => { event.preventDefault(); void submit(); }}>
    <Stack gap="lg">
      <Status>{text.scope}</Status>
      <Input ref={first} label={text.name} required value={name}
        onValueChange={next => { setName(next); edited('name', next.trim() ? undefined : text.nameRequired); }}
        error={error?.field === 'name' ? error.message : undefined} autoComplete="off" readOnly={busy} />
      <SegmentedControl label={text.transport} value={mode} disabled={busy} options={transports}
        onValueChange={next => { setMode(next); setAddress(''); setOptions(''); if (error?.field !== 'name') fail(undefined); }} />
      <Status>{stdio ? text.trustStdio : text.trustHttp}</Status>
      <Input label={stdio ? text.command : text.url} required value={address} readOnly={busy}
        onValueChange={next => { setAddress(next); edited('address', next.trim() ? undefined : stdio ? text.commandRequired : text.urlRequired); }}
        error={error?.field === 'address' ? error.message : undefined} placeholder={stdio ? 'npx' : 'https://example.com/mcp'} autoComplete="off" />
      <Textarea label={text.options} value={options} readOnly={busy} onValueChange={next => { setOptions(next); edited('options'); }}
        placeholder={stdio ? '{"args":["-y","example-mcp"]}' : '{"headers":{"Authorization":"Bearer ${TOKEN}"}}'}
        error={error?.field === 'options' ? error.message : undefined} />
      {error?.field === 'form' && <Status tone="error">{error.message}</Status>}
      <FormActions submit={{ label: i18n.prompts.save, disabled, loading: busy }} cancel={{ label: chat.cancel, onClick: cancel }} />
    </Stack>
  </form></Surface></Stack>;
}

type Challenge = Extract<LoginEvent, { type: 'prompt' }>;
function Reply({ prompt, actions, signal, done }: { prompt: Challenge; actions: Actions; signal: AbortSignal; done(): void }) {
  const [value, change] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  async function submit() {
    if (busy || !value.trim()) return;
    wait(true); fail(false);
    try { await actions.answer(prompt.id, value.trim(), signal); done(); }
    catch { if (!signal.aborted) fail(true); }
    finally { wait(false); }
  }
  return <form onSubmit={event => { event.preventDefault(); void submit(); }}><Stack>
    <Input label={text.callback} value={value} readOnly={busy} onValueChange={change} autoComplete="off" placeholder={prompt.hint} error={error ? text.failed : undefined} />
    <Button variant="primary" type="submit" disabled={!value.trim()} loading={busy}>{text.submit}</Button>
  </Stack></form>;
}

type Operation = 'refresh' | 'reload' | Pick<McpChange, 'name' | 'action'> | { name: string; command: McpCommand };
export function Mcp({ actions, id, confirm, guard, canDiscard }: {
  actions: Actions; id?: string; confirm: typeof openConfirmDialog; guard: FormGuard; canDiscard(): Promise<boolean>;
}) {
  const [data, update] = useState<McpList>();
  const [operation, setOperation] = useState<Operation>();
  const busy = !!operation;
  const [adding, add] = useState(false);
  const [notice, notify] = useState('');
  const [changed, setChanged] = useState(new Set<string>());
  const failures = useFieldErrors();
  const commandErrors = useFieldErrors();
  const [error, fail] = useState('');
  const [url, link] = useState('');
  const [prompt, ask] = useState<Challenge>();
  const controller = useRef<AbortController | null>(null);
  const auth = useRef<HTMLDivElement>(null);
  useEffect(() => { auth.current?.scrollIntoView({ block: 'nearest' }); }, [url, prompt, notice]);
  useEffect(() => { void load(); return () => { controller.current?.abort(); controller.current = null; }; }, []);

  async function run(task: Operation, work: () => Promise<void>) {
    if (busy || guard.submitting) throw new Error('BUSY');
    guard.submitting = typeof task === 'object' && 'action' in task;
    setOperation(task);
    if (typeof task === 'string') fail('');
    else if ('action' in task) failures.report(task.name);
    else commandErrors.report(task.name);
    try { await work(); }
    finally { guard.submitting = false; setOperation(undefined); }
  }
  function load(reload = false) {
    return run(reload ? 'reload' : 'refresh', async () => {
      const next = await actions.mcp(id, reload);
      update(next);
      failures.clear();
      commandErrors.clear();
      if (reload && next.connections && !next.errors.length) setChanged(new Set());
    }).catch(() => fail(reload ? text.reloadFailed : text.refreshFailed));
  }
  // The confirmation dialog owns removal failures. Only inline changes report
  // here; never turn a rejected write into a resolved confirmation.
  function save(change: McpChange) {
    return run({ name: change.name, action: change.action }, async () => {
      const result = await actions.changeMcp(change);
      update({ ...result, connections: data?.connections });
      add(false);
      if (change.action === 'remove') commandErrors.report(change.name);
      if (id) setChanged(previous => new Set(previous).add(change.name));
      if (change.action === 'add') showToast(i18n.ui.withMeta(change.name, text.saved), 'success');
    });
  }
  function change(input: McpChange) {
    void save(input).catch(() => failures.report(input.name, text.saveFailed));
  }
  async function cancel() {
    if (!await canDiscard()) return;
    add(false);
  }
  function command(name: string, action: McpCommand) {
    if (!id) return;
    void run({ name, command: action }, async () => {
      const login = controller.current = new AbortController();
      try {
        await actions.commandMcp(id, action, name, login.signal, event => {
          if (login.signal.aborted) return;
          if (event.type === 'notice') {
            if (event.url && /^https?:\/\//i.test(event.url) && URL.canParse(event.url)) link(event.url);
            if (event.text) notify(event.text);
          } else if (event.type === 'prompt') ask(event);
        });
      } catch (cause) { if (!login.signal.aborted) throw cause; }
      finally {
        if (controller.current === login) {
          controller.current = null;
          ask(undefined); link(''); notify('');
          try { update(await actions.mcp(id)); }
          catch { commandErrors.report(name, text.refreshFailed); }
        }
      }
    }).catch(() => commandErrors.report(name, text.failed));
  }
  const configured = new Map(data?.servers.map(server => [server.name, server]));
  const live = new Map(data?.connections?.map(server => [server.name, server]));
  const names = new Set([...configured.keys(), ...live.keys()]);
  const login = controller.current;
  return (
    <div aria-busy={busy && !login}>
      {adding ? <ServerForm busy={busy} guard={guard} configured={configured} save={save} cancel={cancel} /> : <Stack gap="section">
        <Surface variant="group"><Stack>
          <Row wrap>
            <Button icon="plus" variant="primary" disabled={busy} onClick={() => add(true)}>{text.add}</Button>
            <Button icon="refresh" aria-label={text.refresh} disabled={busy} loading={operation === 'refresh'} onClick={() => load()} />
            {id && <Button disabled={busy} loading={operation === 'reload'} onClick={() => load(true)}>{text.reload}</Button>}
          </Row>
          {error && <Status tone="error">{error}</Status>}
          {[...changed].some(name => !names.has(name)) && <Status>{text.reloadHint}</Status>}
          {!!configured.size && <Status>{text.scope}</Status>}
          {!!live.size && <Status>{text.live}</Status>}
          {!!names.size && data?.connections === null && <Status>{text.unavailable}</Status>}
          {data?.errors.map((message, i) => <Status key={i} tone="error">{message}</Status>)}
          {data && !names.size && <EmptyState icon="server" title={text.empty} />}
        </Stack></Surface>
        {[...names].map(name => {
          const server = configured.get(name), connection = live.get(name);
          const task = typeof operation === 'object' && operation.name === name ? operation : undefined;
          const saving = task && 'action' in task ? task.action : undefined;
          const running = task && 'command' in task ? task.command : undefined;
          const state = connection?.state ?? (server?.enabled === false ? text.disabled : data?.connections && !connection ? text.pending : '');
          const failure = failures.get(name);
          const commandError = commandErrors.get(name);
          const transport = transports.find(item => item.value === server?.transport)?.label ?? server?.transport;
          return <Surface variant="group" key={name}><FormSection title={name}
            description={[transport, state, server?.description].filter(Boolean).join(' · ')}
            actions={server && <Switch aria-label={name} checked={server.enabled} disabled={busy} loading={saving === 'enabled'}
              onCheckedChange={value => change({ name, action: 'enabled', value })} />}>
            {failure && <Status tone="error">{failure}</Status>}
            {changed.has(name) && <Status>{text.reloadHint}</Status>}
            {server && <SettingRow compact label={text.exposure}>
              <Select aria-label={text.exposure} options={modes} value={server.exposure} disabled={busy} loading={saving === 'exposure'}
                onValueChange={value => { if (value) change({ name, action: 'exposure', value }); }} />
            </SettingRow>}
            {!!connection?.tools.length && <FormSection title={text.tools(connection.tools.length)}>
              {connection.tools.map(tool => <SettingRow key={tool.name} label={tool.name} description={tool.description} compact>
                <Code>{tool.exposure}</Code>
              </SettingRow>)}
            </FormSection>}
            <Row wrap>
              {connection && <Button disabled={busy} loading={running === 'reconnect'} onClick={() => command(name, 'reconnect')}>{text.reconnect}</Button>}
              {connection?.oauth && (['login', 'logout'] as const).map(action => <Button key={action} disabled={busy}
                loading={running === action} onClick={() => command(name, action)}>{text[action]}</Button>)}
              {server && <Button variant="destructive" disabled={busy} onClick={() => confirm({ title: text.remove(name), action: chat.delete,
                description: text.removeScope, tone: 'danger', failure: text.removeFailed, onConfirm: () => save({ action: 'remove', name }) })}>{chat.delete}</Button>}
            </Row>
            {commandError && <Status tone="error">{commandError}</Status>}
            {running && login && <div ref={auth}><Stack>
              {notice && <Status>{notice}</Status>}
              {url && <Link href={url} target="_blank">{text.authorize}</Link>}
              {prompt && <Reply key={prompt.id} actions={actions} signal={login.signal} prompt={prompt} done={() => ask(current => current === prompt ? undefined : current)} />}
              <Button onClick={() => login.abort()}>{chat.cancel}</Button>
            </Stack></div>}
          </FormSection></Surface>;
        })}
      </Stack>}
    </div>
  );
}
