import { useEffect, useState } from 'react';
import type { Actions, Extension, ExtensionList, Skill, SkillList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import type { FormGuard } from './navigation.tsx';
import { useFieldErrors } from './screen.tsx';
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

export function Resources({ actions, id, guard }: Props & { guard: FormGuard }) {
  const [kind, setKind] = useState<Kind>('extensions');
  const [data, update] = useState<SkillList | ExtensionList>();
  const [pending, setPending] = useState<'load' | { path: string }>();
  const [previewStale, setPreviewStale] = useState(false);
  const busy = !!pending;
  const [error, fail] = useState('');
  const errors = useFieldErrors();
  const labels = i18n[kind];
  async function load(reload = false) {
    setPending('load'); fail('');
    try { update(await actions[kind](id, reload)); setPreviewStale(false); errors.clear(); }
    catch { fail(reload ? skills.reloadFailed : labels.failed); }
    finally { setPending(undefined); }
  }
  useEffect(() => { void load(); }, [kind]);
  // A newer edit or navigation supersedes the preview, never the saved switch values.
  useEffect(() => {
    if (!previewStale || busy || kind !== 'skills') return;
    return actions.previewSkills(next => { update(next); setPreviewStale(false); });
  }, [previewStale, busy, kind, actions]);
  async function change(path: string, enabled: boolean) {
    if (!data || busy || guard.submitting) return;
    guard.submitting = true;
    setPending({ path }); errors.report(path);
    try {
      const catalog = await actions.setResource(kind, path, enabled);
      update({ ...data, catalog });
    } catch {
      errors.report(path, labels.saveFailed);
      setPending(undefined);
      return;
    } finally { guard.submitting = false; }
    if (!id && kind === 'skills') setPreviewStale(true);
    setPending(undefined);
  }
  const entries = data ? 'skills' in data ? data.skills : data.extensions : [];
  const loaded = new Map<string, Skill | Extension>(entries.map(item => [item.path, item]));
  const resources = new Map(data?.catalog.map(item => [item.path, item]));
  const paths = new Set([...resources.keys(), ...loaded.keys()]);
  const editable = data?.catalog.some(item => item.scope === 'user');
  return <>
    <Surface variant="group"><Stack>
      <Row justify="between" wrap>
        <SegmentedControl<Kind> aria-label={workspace.extensions} value={kind} disabled={busy}
          options={[{ label: extensions.title, value: 'extensions' }, { label: skills.title, value: 'skills' }]}
          onValueChange={next => { if (next !== kind) { update(undefined); errors.clear(); setKind(next); } }} />
        <Button icon="refresh" loading={pending === 'load'} disabled={busy} onClick={() => load(!!id)}>{id ? skills.reload : workspace.reload}</Button>
      </Row>
      {error && <Status tone="error">{error}</Status>}
      {editable && kind === 'extensions' && <Status>{extensions.trust}</Status>}
      {editable && <Text variant="secondary">{id ? skills.active : skills.preview}</Text>}
      {data && !paths.size && <EmptyState icon="plug" title={labels.empty} />}
    </Stack></Surface>
    {[...paths].map(path => {
      const item = loaded.get(path);
      const skill = item && 'name' in item ? item : undefined;
      const resource = resources.get(path);
      const failure = errors.get(path);
      const name = skill?.name ?? path.split(/[\\/]/).slice(kind === 'extensions' && !/[\\/]index\.[jt]s$/.test(path) ? -1 : -2).join('/');
      const state = id ? (item ? workspace.loaded : workspace.unloaded) : '';
      return <Surface key={path} variant="group"><FormSection title={name} description={path}
        actions={resource?.scope === 'user' && <Switch aria-label={name} checked={resource.enabled} disabled={busy}
          loading={typeof pending === 'object' && pending.path === path} onCheckedChange={enabled => change(path, enabled)} />}>
        {failure && <Status tone="error">{failure}</Status>}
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
