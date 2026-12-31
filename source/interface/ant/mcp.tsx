import { useEffect, useRef, useState } from 'react';
import { Button, Empty, Flex, Input, Popconfirm, Segmented, Select, Skeleton, Switch, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type { Actions, LoginEvent, McpChange, McpCommand, McpList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { mount } from './mount.tsx';

const text = i18n.mcp;
const modes = Object.entries(text.modes).map(([value, label]) => ({ value, label }));
type Prompt = Extract<LoginEvent, {type: 'prompt'}>;

function AddServer({ busy, save, cancel }: {
  busy: boolean; save(change: McpChange): void; cancel(): void;
}) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState('stdio');
  const [target, setTarget] = useState('');
  const [options, setOptions] = useState('');
  const [invalid, setInvalid] = useState(false);
  const stdio = mode === 'stdio';
  const label = stdio ? text.command : text.url;
  function submit() {
    let extra;
    try { extra = JSON.parse(options.trim() || '{}'); }
    catch { return setInvalid(true); }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra) || 'url' in extra || 'command' in extra || 'type' in extra) {
      return setInvalid(true);
    }
    setInvalid(false);
    save({ action: 'add', name: name.trim(), value: { ...extra, [stdio ? 'command' : 'url']: target.trim() } });
  }
  return <Flex vertical gap={10}>
    <Typography.Text>{text.trust}</Typography.Text>
    <Input aria-label={text.name} placeholder={text.name} value={name} onChange={e => setName(e.target.value)} autoCapitalize="off" />
    <Segmented aria-label={text.transport} value={mode} options={[{value:'stdio',label:'Stdio'}, {value:'http',label:'HTTP'}]}
      onChange={value => { setMode(value); setTarget(''); setOptions(''); setInvalid(false); }} />
    <label>{label}<Input aria-label={label} value={target} autoCapitalize="off" onChange={e => setTarget(e.target.value)}
      placeholder={stdio ? 'npx' : 'https://example.com/mcp'} /></label>
    <label>{text.options}<Input.TextArea aria-label={text.options} rows={4} value={options} autoComplete="off" spellCheck={false}
      onChange={e => setOptions(e.target.value)} placeholder={stdio ? '{"args":["-y","example-mcp"]}' : '{"headers":{"Authorization":"Bearer ${TOKEN}"}}'} /></label>
    {invalid && <Typography.Text type="danger" role="alert">{text.invalid}</Typography.Text>}
    <Flex gap={8} justify="end">
      <Button disabled={busy} onClick={cancel}>{i18n.chat.cancel}</Button>
      <Button type="primary" loading={busy} disabled={!name.trim() || !target.trim()} onClick={submit}>{i18n.prompts.save}</Button>
    </Flex>
  </Flex>;
}

function Mcp({ actions, id }: { actions: Actions; id?: string }) {
  const [data, setData] = useState<McpList>();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [url, setUrl] = useState('');
  const [prompt, setPrompt] = useState<Prompt>();
  const [reply, setReply] = useState('');
  const controller = useRef<AbortController | null>(null);

  async function run(work: () => Promise<void>, failure = text.failed) {
    setBusy(true);
    setNotice('');
    setError('');
    try { await work(); }
    catch { setError(failure); }
    finally { setBusy(false); }
  }
  const load = (reload = false) => run(async () => setData(await actions.mcp(id, reload)));
  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [id]);

  function save(change: McpChange) {
    void run(async () => {
      const result = await actions.changeMcp(change);
      setData({ ...result, connections: data?.connections });
      setAdding(false);
      setNotice(text.saved);
    }, change.action === 'add' ? text.invalid : text.failed);
  }

  function command(name: string, action: McpCommand) {
    if (!id) return;
    void run(async () => {
      const login = new AbortController();
      controller.current = login;
      try {
        await actions.commandMcp(id, action, name, login.signal, event => {
          if (event.type === 'prompt') setPrompt(event);
          if (event.type !== 'notice') return;
          if (event.url && /^https?:\/\//i.test(event.url)) { setUrl(event.url); setNotice(''); }
          else if (event.text) setNotice(event.text);
        });
      } catch (cause) {
        if (!login.signal.aborted) throw cause;
        setNotice('');
      } finally {
        controller.current = null;
        setPrompt(undefined);
        setUrl('');
        setReply('');
        setData(await actions.mcp(id));
      }
    });
  }
  async function answer() {
    if (!prompt || !controller.current) return;
    try {
      await actions.answer(prompt.id, reply.trim(), controller.current.signal);
      setReply('');
      setPrompt(undefined);
    } catch { setError(text.failed); }
  }

  const configured = new Map(data?.servers.map(server => [server.name, server]));
  const live = new Map(data?.connections?.map(server => [server.name, server]));
  const names = new Set([...configured.keys(), ...live.keys()]);
  return <Flex vertical gap={12} style={{overflowWrap:'anywhere'}}>
    {!adding && <Flex gap={8} wrap>
      <Button type="primary" icon={<PlusOutlined />} disabled={busy} onClick={() => { setError(''); setNotice(''); setAdding(true); }}>{text.add}</Button>
      <Button icon={<ReloadOutlined />} disabled={busy} onClick={() => load()}>{text.refresh}</Button>
      {id && <Button disabled={busy} onClick={() => load(true)}>{text.reload}</Button>}
    </Flex>}
    {adding && <AddServer busy={busy} save={save} cancel={() => { setAdding(false); setError(''); }} />}
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
    {notice && <Typography.Text role="status">{notice}</Typography.Text>}
    {url && <Typography.Link href={url} target="_blank" rel="noopener noreferrer">{text.authorize}</Typography.Link>}
    {prompt && <>
      <Typography.Text>{text.callback}</Typography.Text>
      <Input aria-label={text.callback} value={reply} placeholder={prompt.hint} autoComplete="off" onChange={e => setReply(e.target.value)} />
      <Button disabled={!reply.trim()} onClick={answer}>{text.submit}</Button>
    </>}
    {(url || prompt) && <Button onClick={() => controller.current?.abort()}>{i18n.chat.cancel}</Button>}
    {!adding && <>
      <Typography.Text type="secondary">{id ? text.live : text.preview}</Typography.Text>
      {data?.connections === null && <Typography.Text type="warning">{text.unavailable}</Typography.Text>}
      {data?.errors.map((message, i) => <Typography.Text key={i} type="danger">{message}</Typography.Text>)}
      {!data && busy && <Skeleton active />}
      {data && !names.size && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text.empty} />}
      {Array.from(names, name => {
        const server = configured.get(name), connection = live.get(name);
        return <Flex key={name} vertical gap={8} style={{borderTop:'1px solid var(--border)', paddingTop:12}}>
          <Flex justify="space-between" gap={8}>
            <strong>{name}</strong>
            {server && <Switch aria-label={name} disabled={busy} checked={server.enabled} onChange={value => save({name, action:'enabled', value})} />}
          </Flex>
          <Typography.Text type="secondary">{[server?.transport, connection?.state ?? (server?.enabled === false ? text.disabled : id ? text.pending : ''), server?.description].filter(Boolean).join(' · ')}</Typography.Text>
          {server && <Flex align="center" gap={8} wrap>
            <span>{text.exposure}</span><Select aria-label={text.exposure} disabled={busy} value={server.exposure} options={modes}
              style={{minWidth:150}} onChange={value => save({name, action:'exposure', value})} />
          </Flex>}
          {!!connection?.tools.length && <details><summary>{text.tools(connection.tools.length)}</summary>
            {connection.tools.map(tool => <p key={tool.name}><code>{tool.name}</code> · {tool.exposure}<br/>{tool.description}</p>)}
          </details>}
          <Flex wrap gap={6}>
            {connection && <Button disabled={busy} onClick={() => command(name, 'reconnect')}>{text.reconnect}</Button>}
            {connection?.oauth && <>
              <Button disabled={busy} onClick={() => command(name, 'login')}>{text.login}</Button>
              <Button disabled={busy} onClick={() => command(name, 'logout')}>{text.logout}</Button>
            </>}
            {server && <Popconfirm title={text.remove(name)} onConfirm={() => save({action:'remove',name})}>
              <Button danger disabled={busy}>{i18n.chat.delete}</Button>
            </Popconfirm>}
          </Flex>
        </Flex>;
      })}
    </>}
  </Flex>;
}

export function renderMcp(body: HTMLElement, actions: Actions, id?: string) {
  const host = document.createElement('div');
  host.className = 'ui-section';
  body.append(host);
  const view = mount(host);
  view.render(<Mcp actions={actions} id={id} />);
  return view.unmount;
}
