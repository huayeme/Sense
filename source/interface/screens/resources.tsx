import { useEffect, useState } from 'react';
import type { Actions, Extension, ExtensionList, Skill, SkillList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { Button, CopyButton, EmptyState, FormSection, ReadOnlyText, Row, SegmentedControl,
  Stack, Status, Surface, Switch, Text } from '../ui.ts';

const { skills, extensions, workspace } = i18n;
type Kind = 'skills' | 'extensions';
type Props = { actions: Actions; id?: string };

function SkillDetails({ skill, actions, id }: Props & { skill: Skill }) {
  const [body, show] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  const command = `/skill:${skill.name}`;
  async function toggle() {
    if (body !== undefined) return show(undefined);
    setBusy(true); fail(false);
    try { show((await actions.skill(skill.path, id)).body); }
    catch { fail(true); }
    finally { setBusy(false); }
  }
  return <Stack>
    <Text>{skill.description}</Text>
    <Row wrap>
      <Text>{command}</Text>
      <CopyButton text={command} copyLabel={skills.copy} copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} />
      <Button loading={busy} onClick={toggle}>{skills.details}</Button>
    </Row>
    {error && <Status tone="error">{skills.failed}</Status>}
    {body !== undefined && <ReadOnlyText label={skills.content}>{body}</ReadOnlyText>}
  </Stack>;
}

export function Resources({ actions, id }: Props) {
  const [kind, setKind] = useState<Kind>('extensions');
  const [data, update] = useState<SkillList | ExtensionList>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const labels = i18n[kind];
  async function run(work: () => Promise<SkillList | ExtensionList>, failure: string) {
    setBusy(true); fail('');
    try { update(await work()); }
    catch { fail(failure); }
    finally { setBusy(false); }
  }
  function load(reload = false) {
    return run(() => actions[kind](id, reload), reload ? skills.reloadFailed : labels.failed);
  }
  useEffect(() => { void load(); }, [kind]);
  function change(path: string, enabled: boolean) {
    if (!data) return;
    void run(async () => {
      const catalog = await actions.setResource(kind, path, enabled);
      return id || kind === 'extensions' ? { ...data, catalog } : actions.skills();
    }, labels.saveFailed);
  }
  const entries = data ? 'skills' in data ? data.skills : data.extensions : [];
  const loaded = new Map<string, Skill | Extension>(entries.map(item => [item.path, item]));
  const resources = new Map(data?.catalog.map(item => [item.path, item]));
  const paths = new Set([...resources.keys(), ...loaded.keys()]);
  return <>
    <Surface variant="group"><Stack>
      <Row justify="between" wrap>
        <SegmentedControl<Kind> label={workspace.extensions} value={kind} disabled={busy}
          options={[{ label: extensions.title, value: 'extensions' }, { label: skills.title, value: 'skills' }]}
          onValueChange={next => { if (next !== kind) { update(undefined); setKind(next); } }} />
        <Button icon="refresh" loading={busy} onClick={() => load(!!id)}>{id ? skills.reload : workspace.reload}</Button>
      </Row>
      {error && <Status tone="error">{error}</Status>}
      {kind === 'extensions' && <Status>{extensions.trust}</Status>}
      <Status>{id ? skills.active : labels.preview}</Status>
      {data && !paths.size && <EmptyState icon="plug" title={labels.empty} />}
    </Stack></Surface>
    {[...paths].map(path => {
      const item = loaded.get(path);
      const skill = item && 'name' in item ? item : undefined;
      const resource = resources.get(path);
      const name = skill?.name ?? path.split(/[\\/]/).slice(kind === 'extensions' && !/[\\/]index\.[jt]s$/.test(path) ? -1 : -2).join('/');
      const state = id ? (item ? workspace.loaded : workspace.unloaded) : '';
      return <Surface key={path} variant="group"><FormSection title={name} description={path}
        actions={resource?.scope === 'user' && <Switch aria-label={name} checked={resource.enabled} disabled={busy}
          onCheckedChange={enabled => change(path, enabled)} />}>
        {(state || skill?.manualOnly) && <Status>{[state, skill?.manualOnly && skills.manual].filter(Boolean).join(' · ')}</Status>}
        {skill && <SkillDetails skill={skill} actions={actions} id={id} />}
        {item && 'commands' in item && <>
          {!!item.commands.length && <Status>{`${extensions.commands} /${item.commands.join(' /')}`}</Status>}
          {!!item.tools.length && <Status>{`${extensions.tools} ${item.tools.join(' ')}`}</Status>}
        </>}
      </FormSection></Surface>;
    })}
    {!!data?.diagnostics.length && <Surface variant="group"><FormSection title={skills.diagnostics}>
      {data.diagnostics.map(({ message, path }, i) => <Status key={i}>{path ? `${path}: ${message}` : message}</Status>)}
    </FormSection></Surface>}
  </>;
}
