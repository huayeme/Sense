import { useEffect, useState } from 'react';
import { Button, Empty, Flex, Segmented, Skeleton, Switch, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type { Actions, Extension, ExtensionList, Skill, SkillList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { mount } from './mount.tsx';

const text = i18n.skills;
type Props = { actions: Actions; id?: string };

function SkillDetails({ actions, id, skill }: Props & { skill: Skill }) {
  const [body, setBody] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    if (body !== undefined) return setBody(undefined);
    setLoading(true);
    setFailed(false);
    try { setBody((await actions.skill(skill.path, id)).body); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }
  return <>
    <Flex align="center" justify="space-between" gap={8} wrap>
      <Typography.Text code copyable>{`/skill:${skill.name}`}</Typography.Text>
      <Button size="small" type="link" loading={loading} aria-expanded={body !== undefined} onClick={toggle}>{text.details}</Button>
    </Flex>
    {failed && <Typography.Text type="danger" role="alert">{text.failed}</Typography.Text>}
    {body !== undefined && <div className="ui-readonly-text" aria-label={text.content}>{body}</div>}
  </>;
}

type Kind = 'skills' | 'extensions';

function Resources({ actions, id }: Props) {
  const [kind, setKind] = useState<Kind>('extensions');
  const labels = i18n[kind];
  const [data, setData] = useState<SkillList | ExtensionList>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function load(reload = false) {
    setBusy('load');
    setError('');
    try { setData(await actions[kind](id, reload)); }
    catch { setError(reload ? text.reloadFailed : labels.failed); }
    finally { setBusy(''); }
  }
  useEffect(() => { void load(); }, [id, kind]);

  async function change(path: string, enabled: boolean) {
    if (!data || busy) return;
    setBusy(path);
    setError('');
    try {
      const catalog = await actions.setResource(kind, path, enabled);
      // Existing sessions retain Pi's loaded resources until an explicit reload.
      if (id || kind === 'extensions') setData({ ...data, catalog });
      else await load();
    } catch { setError(labels.saveFailed); }
    finally { setBusy(''); }
  }

  const entries = data && ('skills' in data ? data.skills : data.extensions);
  const loaded = new Map<string, Skill | Extension>(entries?.map(item => [item.path, item]));
  const resources = new Map(data?.catalog.map(item => [item.path, item]));
  const paths = new Set([...resources.keys(), ...loaded.keys()]);
  return <Flex vertical gap={12} style={{ overflowWrap: 'anywhere' }}>
    <Flex justify="space-between" align="center" wrap gap={8}>
      <Segmented<Kind> disabled={!!busy} value={kind} options={[
        { label: i18n.extensions.title, value: 'extensions' }, { label: text.title, value: 'skills' },
      ]} onChange={next => { setData(undefined); setError(''); setKind(next); }} />
      <Button icon={<ReloadOutlined />} loading={busy === 'load'} disabled={!!busy} onClick={() => load(!!id)}>
        {id ? text.reload : i18n.workspace.reload}
      </Button>
    </Flex>
    {kind === 'extensions' && <Typography.Text>{i18n.extensions.trust}</Typography.Text>}
    <Typography.Text type="secondary">{id ? text.active : labels.preview}</Typography.Text>
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
    {!data && busy && <Skeleton active />}
    {data && !paths.size && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={labels.empty} />}
    {Array.from(paths, path => {
      const item = loaded.get(path);
      const skill = item && 'name' in item ? item : undefined;
      const extension = item && 'commands' in item ? item : undefined;
      const resource = resources.get(path);
      const name = skill?.name ?? (kind === 'extensions' && !path.endsWith('/index.ts') && !path.endsWith('/index.js')
        ? path.split('/').at(-1)! : path.split('/').slice(-2).join('/'));
      return <Flex key={path} vertical gap={6} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <Flex justify="space-between" align="center" gap={8}>
          <Flex align="center" wrap gap={6}>
            <strong>{name}</strong>
            {id && <Tag color={item ? 'green' : undefined}>{item ? i18n.workspace.loaded : i18n.workspace.unloaded}</Tag>}
            {skill?.manualOnly && <Tag>{text.manual}</Tag>}
          </Flex>
          {resource?.scope === 'user' && <Switch aria-label={name} checked={resource.enabled} loading={busy === path}
            disabled={!!busy} onChange={enabled => change(path, enabled)} />}
        </Flex>
        {!!extension?.commands.length && <Typography.Text>
          {i18n.extensions.commands} {extension.commands.map(command => <code key={command}>/{command}</code>)}
        </Typography.Text>}
        {!!extension?.tools.length && <Typography.Text>
          {i18n.extensions.tools} {extension.tools.map(tool => <code key={tool}>{tool}</code>)}
        </Typography.Text>}
        {skill && <Typography.Text>{skill.description}</Typography.Text>}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{path}</Typography.Text>
        {skill && busy !== 'load' && <SkillDetails id={id} actions={actions} skill={skill} />}
      </Flex>;
    })}
    {!!data?.diagnostics.length && <h4 className="ui-section-title t-section">{text.diagnostics}</h4>}
    {data?.diagnostics.map(({ message, path }, index) => <Typography.Text key={index} type="warning">
      {path && `${path}: `}{message}
    </Typography.Text>)}
  </Flex>;
}

export function renderResources(body: HTMLElement, actions: Actions, id?: string) {
  const host = document.createElement('div');
  host.className = 'ui-section';
  body.append(host);
  const view = mount(host);
  view.render(<Resources actions={actions} id={id} />);
  return view.unmount;
}
