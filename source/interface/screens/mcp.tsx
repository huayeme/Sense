import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormGuard } from './navigation.tsx';
import type { Actions, LoginEvent, McpChange, McpCommand, McpList } from '../index.ts';
import type { openConfirmDialog } from './feedback.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, Code, EmptyState, FormActions, FormSection, Input, Link, Row, SegmentedControl, Select,
  SettingRow, Stack, Status, Surface, Switch, Textarea } from '../ui.ts';

const { mcp: text, chat } = i18n;
const modes = Object.entries(text.modes).map(([value, label]) => ({ value, label }));

function ServerForm({ save, cancel, busy, guard }: {
  save(change: McpChange): void; cancel(): void; busy: boolean; guard: FormGuard;
}) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'stdio' | 'http'>('stdio');
  const [address, setAddress] = useState('');
  const [options, setOptions] = useState('');
  const [invalid, fail] = useState(false);
  const stdio = mode === 'stdio';
  const disabled = !name.trim() || !address.trim();
  const dirty = !!(name || address || options || !stdio);
  useLayoutEffect(() => {
    guard.dirty = dirty;
    return () => { guard.dirty = false; };
  }, [guard, dirty]);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  function submit() {
    if (busy || disabled) return;
    let config: unknown;
    try { config = JSON.parse(options.trim() || '{}'); }
    catch { return fail(true); }
    if (!config || typeof config !== 'object' || Array.isArray(config) || 'url' in config || 'command' in config || 'type' in config) return fail(true);
    save({ action: 'add', name: name.trim(), value: { ...config, [stdio ? 'command' : 'url']: address.trim() } });
  }
  return <Stack measure="form"><Surface variant="group"><form onSubmit={event => { event.preventDefault(); submit(); }}>
    <Stack gap="lg">
      <Status>{text.trust}</Status>
      <Input ref={first} label={text.name} value={name} onValueChange={setName} autoComplete="off" readOnly={busy} />
      <SegmentedControl label={text.transport} value={mode} disabled={busy} options={[{ value: 'stdio', label: 'Stdio' }, { value: 'http', label: 'HTTP' }]}
        onValueChange={next => { setMode(next); setAddress(''); setOptions(''); fail(false); }} />
      <Input label={stdio ? text.command : text.url} value={address} readOnly={busy} onValueChange={setAddress}
        placeholder={stdio ? 'npx' : 'https://example.com/mcp'} autoComplete="off" />
      <Textarea label={text.options} value={options} readOnly={busy} onValueChange={next => { setOptions(next); fail(false); }}
        placeholder={stdio ? '{"args":["-y","example-mcp"]}' : '{"headers":{"Authorization":"Bearer ${TOKEN}"}}'} error={invalid ? text.invalid : undefined} />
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
    setOperation(task); notify(''); fail('');
    try { await work(); }
    finally { guard.submitting = false; setOperation(undefined); }
  }
  function load(reload = false) {
    return run(reload ? 'reload' : 'refresh', async () => update(await actions.mcp(id, reload)))
      .catch(() => fail(text.refreshFailed));
  }
  // The confirmation dialog owns removal failures. Only inline changes report
  // here; never turn a rejected write into a resolved confirmation.
  function save(change: McpChange) {
    return run({ name: change.name, action: change.action }, async () => {
      const result = await actions.changeMcp(change);
      update({ ...result, connections: data?.connections });
      add(false); notify(text.saved);
    });
  }
  function change(input: McpChange) {
    void save(input).catch(error => fail(input.action === 'add' && error instanceof Error && error.message === 'INVALID_INPUT'
      ? text.invalid : text.failed));
  }
  async function cancel() {
    if (!await canDiscard()) return;
    fail(''); add(false);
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
          ask(undefined); link('');
          try { update(await actions.mcp(id)); }
          catch { fail(text.refreshFailed); }
        }
      }
    }).catch(() => fail(text.failed));
  }
  const configured = new Map(data?.servers.map(server => [server.name, server]));
  const live = new Map(data?.connections?.map(server => [server.name, server]));
  const names = new Set([...configured.keys(), ...live.keys()]);
  const login = controller.current;
  return <>
    <div aria-busy={busy}>
      {adding ? <ServerForm busy={busy} guard={guard} save={change} cancel={cancel} /> : <Stack gap="section">
        <Surface variant="group"><Stack>
          <Row wrap>
            <Button icon="plus" variant="primary" disabled={busy} onClick={() => { notify(''); fail(''); add(true); }}>{text.add}</Button>
            <Button icon="refresh" aria-label={text.refresh} disabled={busy} loading={operation === 'refresh'} onClick={() => load()} />
            {id && <Button disabled={busy} loading={operation === 'reload'} onClick={() => load(true)}>{text.reload}</Button>}
          </Row>
          <Status>{id ? text.live : text.preview}</Status>
          {data?.connections === null && <Status>{text.unavailable}</Status>}
          {data?.errors.map((message, i) => <Status key={i} tone="error">{message}</Status>)}
          {data && !names.size && <EmptyState icon="server" title={text.empty} />}
        </Stack></Surface>
        {[...names].map(name => {
          const server = configured.get(name), connection = live.get(name);
          const task = typeof operation === 'object' && operation.name === name ? operation : undefined;
          const saving = task && 'action' in task ? task.action : undefined;
          const running = task && 'command' in task ? task.command : undefined;
          const state = connection?.state ?? (server?.enabled === false ? text.disabled : id ? text.pending : '');
          return <Surface variant="group" key={name}><FormSection title={name}
            description={[server?.transport, state, server?.description].filter(Boolean).join(' · ')}
            actions={server && <Switch aria-label={name} checked={server.enabled} disabled={busy} loading={saving === 'enabled'}
              onCheckedChange={value => change({ name, action: 'enabled', value })} />}>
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
                tone: 'danger', failure: text.failed, onConfirm: () => save({ action: 'remove', name }) })}>{chat.delete}</Button>}
            </Row>
          </FormSection></Surface>;
        })}
      </Stack>}
    </div>
    {notice && <Status>{notice}</Status>}
    {error && <Status tone="error">{error}</Status>}
    {login && <Surface variant="group" ref={auth}><Stack>
      {url && <Link href={url} target="_blank">{text.authorize}</Link>}
      {prompt && <Reply key={prompt.id} actions={actions} signal={login.signal} prompt={prompt} done={() => ask(current => current === prompt ? undefined : current)} />}
      <Button onClick={() => login.abort()}>{chat.cancel}</Button>
    </Stack></Surface>}
  </>;
}
