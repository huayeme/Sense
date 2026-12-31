import type { Actions, ViewState } from '../index.ts';
import type { Modal, PageContext } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import { unavailable } from '../unavailable.ts';
import {
  createSkeleton, createException, createActionRow, createButton, createCopyableText, createInput, createEmptyState, createField, createFormSection,
  createIconButton, createSearchItem, createRowList, createSectionForm, createSegmented, createSettingRow,
  renderSkills, createSwitch, el, openConfirmDialog,
} from '../components/index.ts';
import { loadPrompt, openPromptPage } from './prompts.ts';

type Workspace = ViewState['workspace'];

import { target } from './settings-index.ts';

const isTrusted = (ws: Workspace) => ws.policy === 'trust';

function renderResources(body: HTMLElement, ctx: PageContext, ws: Workspace) {
  const trusted = isTrusted(ws);
  const pending = ws.resources.filter(item => (item.override ?? item.enabled) !== item.loaded).length;
  const reload = createButton(pending ? i18n.workspace.reloadCount(pending) : i18n.workspace.reload, {
    icon: 'refresh', disabled: !trusted,
    onClick: () => unavailable(i18n.unsupported.reload),
  });
  const list = createFormSection(i18n.workspace.resources, {
    actions: reload,
    subtitle: trusted ? '' : i18n.workspace.untrusted,
  });
  for (const item of ws.resources) {
    const enabled = item.override ?? item.enabled;
    const state = enabled !== item.loaded ? i18n.workspace.pending : item.loaded ? i18n.workspace.loaded : i18n.workspace.unloaded;
    const toggle = createSwitch({
      label: item.name, checked: enabled, disabled: !trusted,
      onChange(value) {
        item.override = value;
        ctx.rerender();
      },
    });
    const restore = createIconButton('undo', {
      label: i18n.workspace.restore(item.name), disabled: !trusted || item.override == null,
      onClick() {
        delete item.override;
        ctx.rerender();
      },
    });
    const remove = createIconButton('trash', {
      label: i18n.workspace.backupLabel(item.name), variant: 'destructive', disabled: !trusted,
      onClick: () => openConfirmDialog({
        tone: 'danger', action: i18n.workspace.backup,
        title: i18n.workspace.confirmAction(i18n.workspace.backup, item.name),
        description: i18n.workspace.backupDescription(item.path),
        onConfirm: () => unavailable(i18n.unsupported.backup),
      }),
    });
    const description = trusted ? i18n.ui.withMeta(item.kind, state) : item.kind;
    const row = createSettingRow(item.name, [restore, remove, toggle.root], { description });
    row.title = item.path;
    list.append(row);
  }
  if (!ws.resources.length) list.append(createEmptyState({ icon: 'plug', title: i18n.workspace.empty }));
  body.append(list);

  if (ws.packages.length) {
    const packages = createFormSection(i18n.workspace.package);
    for (const pkg of ws.packages) {
      const action = pkg.managed ? i18n.workspace.uninstall : i18n.workspace.removeSource;
      const remove = createButton(action, {
        variant: 'destructive', disabled: !trusted,
        onClick: () => openConfirmDialog({
          tone: pkg.managed ? 'danger' : 'destructive', action,
          title: i18n.workspace.confirmAction(action, pkg.name),
          description: pkg.managed ? i18n.workspace.uninstallWarning : i18n.workspace.removeWarning,
          onConfirm: () => unavailable(pkg.managed ? i18n.unsupported.uninstall : action),
        }),
      });
      packages.append(createSettingRow(pkg.name, remove));
    }
    body.append(packages);
  }
}

function directoryKey(dir: string) {
  const path = dir.replaceAll('\\', '/').replace(/\/+$/, '') || '/';
  return /^[a-z]:/i.test(path) ? path.toLowerCase() : path;
}

export function createWorkspaceView(current: Workspace, actions: Actions, activeId: () => string | undefined) {
  const favorites = new Map<string, Workspace>();

  function renderSwitcher(body: HTMLElement) {
    const input = createInput();
    input.ariaLabel = i18n.workspace.path;
    input.placeholder = i18n.workspace.enterPath;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const currentKey = current.dir && directoryKey(current.dir);

    const save = createButton(i18n.chat.favorite, {
      icon: 'star',
      onClick: () => unavailable(i18n.unsupported.favoriteWorkspace),
    });
    const change = createButton(i18n.workspace.switch, { type: 'submit', variant: 'primary' });
    function syncActions() {
      const dir = input.value.trim();
      const key = directoryKey(dir);
      const saved = Boolean(dir) && favorites.has(key);
      save.disabled = !dir || saved;
      save.setLabel(saved ? i18n.workspace.favorite : i18n.chat.favorite);
      change.disabled = !dir || key === currentKey;
    }
    input.oninput = syncActions;
    body.append(createSectionForm(input, [save, change], () => { if (!change.disabled) unavailable(i18n.workspace.switchWorkspace); }));

    const list = createFormSection(i18n.workspace.favorites);
    const results = createRowList();
    list.append(results);
    body.append(list);
    function renderFavorites() {
      syncActions();
      results.replaceChildren();
      if (!favorites.size) results.append(createEmptyState({ title: i18n.workspace.noFavorites }));
      for (const [key, ws] of favorites) {
        const select = createSearchItem({ icon: 'folder', title: ws.name, detail: ws.dir,
          current: ws === current, onClick: () => unavailable(i18n.workspace.switchWorkspace) });
        select.title = ws.dir;
        const remove = createIconButton('close', {
          label: i18n.workspace.unfavorite(ws.name), variant: 'destructive',
          onClick() {
            favorites.delete(key);
            renderFavorites();
          },
        });
        results.append(createActionRow(select, remove));
      }
    }
    renderFavorites();
  }

  function open(page: string, modal: Modal) {
    const ws = current;
    if (page === 'switch') {
      modal.pushSubpage({ title: i18n.workspace.switchWorkspace, render: renderSwitcher });
    } else if (page === 'resources') {
      const id = activeId();
      let dispose: (() => void) | undefined;
      modal.pushSubpage({
        title: i18n.workspace.extensions, onBack: () => dispose?.(),
        render(body, ctx) {
          dispose?.();
          dispose = renderSkills(body, actions, id);
          if (ws.resources.length || ws.packages.length) renderResources(body, ctx, ws);
        },
      });
    }
  }

  function render(content: HTMLElement, modal: Modal, returnHome: () => void) {
    const ws = current;
    if (ws.status !== 'ready') {
      content.append(ws.status === 'loading' ? createSkeleton('workspace') :
        createException('failed', actions.retryWorkspace, returnHome));
      return;
    }
    const info = createFormSection(i18n.workspace.current, {
      actions: target('switch', createButton(i18n.workspace.switch, { onClick: () => open('switch', modal) })),
    });
    const name = createInput({ commitOnEnter: true, escapeValue: () => ws.name });
    name.ariaLabel = i18n.workspace.workspaceName;
    name.maxLength = 80;
    name.value = ws.name;
    const field = createField(name);
    name.onchange = () => {
      name.value = name.value.trim();
      if (!name.value) return field.setError(i18n.workspace.nameRequired);
      if (name.value === ws.name) return;
      name.value = ws.name;
      unavailable(i18n.unsupported.renameWorkspace);
    };
    const path = createCopyableText({ label: i18n.workspace.workspaceDirectory, text: ws.dir,
      copyLabel: i18n.workspace.copyDirectory, fallbackMessage: i18n.workspace.copyManually });
    target('workspace', info).append(
      target('name', createSettingRow(i18n.workspace.name, field.root, { compact: true })),
      target('directory', createSettingRow(i18n.workspace.directory, path)),
      target('chats', createSettingRow(i18n.workspace.chats, el('span', 't-body', ws.sessions.length))),
    );

    const project = createFormSection(i18n.workspace.project);
    const policy = createSegmented({
      label: i18n.workspace.trustPolicy, value: ws.policy,
      options: [
        { value: 'trust', label: i18n.workspace.trusted },
        { value: 'block', label: i18n.workspace.blocked },
      ],
      onChange() {
        policy.setValue(ws.policy);
        unavailable(i18n.unsupported.trust);
      },
    });
    project.append(
      target('trustPolicy', createSettingRow(i18n.workspace.trustPolicy, policy.root, { compact: true })),
      createSettingRow(i18n.prompts.project, target('prompt', createButton(i18n.custom.edit, { async onClick(event) {
        const prompt = await loadPrompt(event.currentTarget as HTMLButtonElement, actions, 'project');
        if (prompt) openPromptPage(modal, 'project', actions, prompt);
      } }))),
      createSettingRow(i18n.workspace.extensions, target('resources', createButton(i18n.chat.manage, { onClick: () => open('resources', modal) }))),
    );
    content.append(info, project);
  }

  return {
    get current() { return current; },
    render, open,
  };
}
