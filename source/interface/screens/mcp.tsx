import { useEffect, useRef, useState } from 'react';
import type { Actions, LoginEvent, McpChange, McpCommand, McpList } from '../index.ts';
import type { openConfirmDialog } from './feedback.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, Code, EmptyState, FormActions, FormSection, Input, Link, Row, SegmentedControl, Select,
  SettingRow, Stack, Status, Surface, Switch, Textarea } from '../ui.ts';

const { mcp: text, chat } = i18n;
const modes = Object.entries(text.modes).map(([value, label]) => ({ value, label }));

function ServerForm({ save, cancel, busy }: { save(change: McpChange): void; cancel(): void; busy: boolean }) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'stdio' | 'http'>('stdio');
  const [address, setAddress] = useState('');
  const [options, setOptions] = useState('');
  const [invalid, fail] = useState(false);
  const stdio = mode === 'stdio';
  const disabled = !name.trim() || !address.trim();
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
      <Input ref={first} label={text.name} value={name} onValueChange={setName} autoComplete="off" />
      <SegmentedControl label={text.transport} value={mode} options={[{ value: 'stdio', label: 'Stdio' }, { value: 'http', label: 'HTTP' }]}
        onValueChange={next => { setMode(next); setAddress(''); setOptions(''); fail(false); }} />
      <Input label={stdio ? text.command : text.url} value={address} onValueChange={setAddress}
        placeholder={stdio ? 'npx' : 'https://example.com/mcp'} autoComplete="off" />
      <Textarea label={text.options} value={options} onValueChange={next => { setOptions(next); fail(false); }}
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
    <Input label={text.callback} value={value} onValueChange={change} autoComplete="off" placeholder={prompt.hint} error={error ? text.failed : undefined} />
    <Button variant="primary" type="submit" disabled={!value.trim()} loading={busy}>{text.submit}</Button>
  </Stack></form>;
}

export function Mcp({ actions, id, confirm }: { actions: Actions; id?: string; confirm: typeof openConfirmDialog }) {
  const [data, update] = useState<McpList>();
  const [busy, setBusy] = useState(false);
  const [adding, add] = useState(false);
  const [notice, notify] = useState('');
  const [error, fail] = useState('');
  const [url, link] = useState('');
  const [prompt, ask] = useState<Challenge>();
  const controller = useRef<AbortController | null>(null);
  const auth = useRef<HTMLDivElement>(null);
  useEffect(() => { auth.current?.scrollIntoView({ block: 'nearest' }); }, [url, prompt, notice]);
  useEffect(() => { void load(); return () => { controller.current?.abort(); controller.current = null; }; }, []);

  async function run(work: () => Promise<void>, failure = text.failed) {
    if (busy) return;
    setBusy(true); notify(''); fail('');
    try { await work(); }
    catch { fail(failure); }
    finally { setBusy(false); }
  }
  const load = (reload = false) => run(async () => update(await actions.mcp(id, reload)));
  function save(change: McpChange) {
    void run(async () => {
      const result = await actions.changeMcp(change);
      update({ ...result, connections: data?.connections });
      add(false); notify(text.saved);
    }, change.action === 'add' ? text.invalid : text.failed);
  }
  function command(name: string, action: McpCommand) {
    if (!id) return;
    void run(async () => {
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
          ask(undefined); link(''); update(await actions.mcp(id));
        }
      }
    });
  }
  const configured = new Map(data?.servers.map(server => [server.name, server]));
  const live = new Map(data?.connections?.map(server => [server.name, server]));
  const names = new Set([...configured.keys(), ...live.keys()]);
  const login = controller.current;
  return <>
    <div inert={busy} aria-busy={busy}>
      {adding ? <ServerForm busy={busy} save={save} cancel={() => { fail(''); add(false); }} /> : <Stack gap="section">
        <Surface variant="group"><Stack>
          <Row wrap>
            <Button icon="plus" variant="primary" onClick={() => { notify(''); fail(''); add(true); }}>{text.add}</Button>
            <Button icon="refresh" aria-label={text.refresh} loading={busy} onClick={() => load()} />
            {id && <Button onClick={() => load(true)}>{text.reload}</Button>}
          </Row>
          <Status>{id ? text.live : text.preview}</Status>
          {data?.connections === null && <Status>{text.unavailable}</Status>}
          {data?.errors.map((message, i) => <Status key={i} tone="error">{message}</Status>)}
          {data && !names.size && <EmptyState icon="server" title={text.empty} />}
        </Stack></Surface>
        {[...names].map(name => {
          const server = configured.get(name), connection = live.get(name);
          const state = connection?.state ?? (server?.enabled === false ? text.disabled : id ? text.pending : '');
          return <Surface variant="group" key={name}><FormSection title={name}
            description={[server?.transport, state, server?.description].filter(Boolean).join(' · ')}
            actions={server && <Switch aria-label={name} checked={server.enabled} onCheckedChange={value => save({ name, action: 'enabled', value })} />}>
            {server && <SettingRow compact label={text.exposure}>
              <Select aria-label={text.exposure} options={modes} value={server.exposure}
                onValueChange={value => { if (value) save({ name, action: 'exposure', value }); }} />
            </SettingRow>}
            {!!connection?.tools.length && <FormSection title={text.tools(connection.tools.length)}>
              {connection.tools.map(tool => <SettingRow key={tool.name} label={tool.name} description={tool.description} compact>
                <Code>{tool.exposure}</Code>
              </SettingRow>)}
            </FormSection>}
            <Row wrap>
              {connection && <Button onClick={() => command(name, 'reconnect')}>{text.reconnect}</Button>}
              {connection?.oauth && (['login', 'logout'] as const).map(action => <Button key={action} onClick={() => command(name, action)}>{text[action]}</Button>)}
              {server && <Button variant="destructive" onClick={() => confirm({ title: text.remove(name), action: chat.delete,
                tone: 'danger', onConfirm: () => save({ action: 'remove', name }) })}>{chat.delete}</Button>}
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
