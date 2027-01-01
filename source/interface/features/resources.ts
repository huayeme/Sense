import { typeElement } from '../atoms/typography.ts';
import type { Actions, Extension, ExtensionList, Skill, SkillList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createActionBar, createButton, createCopyButton, createEmptyState, createFormSection, createSegmented,
  createSettingRow, createSpinner, createStatus, createSwitch, el,
} from '../components/index.ts';

const text = i18n.skills;
type Kind = 'skills' | 'extensions';

function skillDetails(skill: Skill, actions: Actions, id?: string) {
  const command = `/skill:${skill.name}`;
  const block = el('div', 'sense-col');
  const content = typeElement('div', 'body', 'ui-readonly-text');
  content.ariaLabel = text.content;
  content.hidden = true;
  const error = createStatus('', true);
  const toggle = createButton(text.details, { async onClick() {
    if (content.hidden) {
      error.textContent = '';
      toggle.setLoading(true);
      try { content.textContent = (await actions.skill(skill.path, id)).body; }
      catch { error.textContent = text.failed; return; }
      finally { toggle.setLoading(false); }
    }
    content.hidden = !content.hidden;
    toggle.ariaExpanded = String(!content.hidden);
  } });
  toggle.ariaExpanded = 'false';
  const copy = createCopyButton(() => command, { label: text.copy });
  block.append(createSettingRow(command, [copy, toggle]), error, content);
  return block;
}

export function renderResources(body: HTMLElement, actions: Actions, id?: string) {
  const host = el('div', 'ui-section sense-col');
  body.append(host);
  let kind: Kind = 'extensions';
  let data: SkillList | ExtensionList | undefined;
  const list = el('div', 'ui-section-stack');
  const error = createStatus('', true);
  const tabs = createSegmented<Kind>({ value: kind, label: i18n.workspace.extensions, options: [
    { label: i18n.extensions.title, value: 'extensions' }, { label: text.title, value: 'skills' },
  ], onChange(next) {
    kind = next;
    data = undefined;
    void load();
  } });
  const reload = createButton(id ? text.reload : i18n.workspace.reload, { icon: 'refresh', onClick: () => void load(!!id) });
  const toolbar = createActionBar({ left: tabs.root, right: reload, wrap: true, flush: true });
  host.append(toolbar, error, list);

  async function run(work: () => Promise<SkillList | ExtensionList>, failure: string) {
    if (host.inert) return;
    host.inert = true;
    host.ariaBusy = 'true';
    error.textContent = '';
    if (!data) list.replaceChildren(createSpinner());
    try { data = await work(); }
    catch { error.textContent = failure; }
    finally {
      host.inert = false;
      host.ariaBusy = 'false';
      render();
    }
  }
  function load(refresh = false) {
    return run(() => actions[kind](id, refresh), refresh ? text.reloadFailed : i18n[kind].failed);
  }
  function change(path: string, enabled: boolean) {
    const current = data;
    if (!current) return;
    void run(async () => {
      const catalog = await actions.setResource(kind, path, enabled);
      // Existing sessions retain Pi's loaded resources until an explicit reload.
      if (id || kind === 'extensions') return { ...current, catalog };
      return actions.skills();
    }, i18n[kind].saveFailed);
  }

  function render() {
    list.replaceChildren();
    if (!data) return;
    const labels = i18n[kind];
    if (kind === 'extensions') list.append(createStatus(i18n.extensions.trust));
    list.append(createStatus(id ? text.active : labels.preview));
    const entries = 'skills' in data ? data.skills : data.extensions;
    const loaded = new Map<string, Skill | Extension>(entries.map(item => [item.path, item]));
    const resources = new Map(data.catalog.map(item => [item.path, item]));
    const paths = new Set([...resources.keys(), ...loaded.keys()]);
    if (!paths.size) list.append(createEmptyState({ icon: 'plug', title: labels.empty }));
    for (const path of paths) {
      const item = loaded.get(path);
      const skill = item && 'name' in item ? item : undefined;
      const resource = resources.get(path);
      const name = skill?.name ?? path.split(/[\\/]/).slice(kind === 'extensions' && !/[\\/]index\.[jt]s$/.test(path) ? -1 : -2).join('/');
      const toggle = resource?.scope === 'user' ? createSwitch({
        label: name, checked: resource.enabled, onChange: enabled => change(path, enabled),
      }).root : null;
      const section = createFormSection(name, { actions: toggle ?? undefined, subtitle: path });
      const state = id ? (item ? i18n.workspace.loaded : i18n.workspace.unloaded) : '';
      if (state || skill?.manualOnly) section.append(createStatus([state, skill?.manualOnly && text.manual].filter(Boolean).join(' · ')));
      if (skill) section.append(typeElement('p', 'body', '', skill.description), skillDetails(skill, actions, id));
      if (item && 'commands' in item) {
        if (item.commands.length) section.append(createStatus(`${i18n.extensions.commands} /${item.commands.join(' /')}`));
        if (item.tools.length) section.append(createStatus(`${i18n.extensions.tools} ${item.tools.join(' ')}`));
      }
      list.append(section);
    }
    if (data.diagnostics.length) {
      const section = createFormSection(text.diagnostics);
      for (const { message, path } of data.diagnostics) section.append(createStatus(path ? `${path}: ${message}` : message));
      list.append(section);
    }
  }
  void load();
}
