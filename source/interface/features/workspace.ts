import type { Actions, ViewState } from '../index.ts';
import type { Modal } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import { unavailable } from '../unavailable.ts';
import {
  createActionRow, createButton, createInput, createEmptyState, createFormSection,
  createIconButton, createSearchItem, createRowList, createSectionForm, createSettingRow,
  openConfirmDialog,
} from '../components/index.ts';
import { renderMcp } from './mcp.ts';
import { renderResources } from './resources.ts';

type Workspace = ViewState['workspace'];

const isTrusted = (ws: Workspace) => ws.policy === 'trust';

function renderPackages(body: HTMLElement, ws: Workspace) {
  const trusted = isTrusted(ws);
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
    } else if (page === 'resources' || page === 'mcp') {
      const id = activeId();
      let dispose: (() => void) | undefined;
      modal.pushSubpage({
        title: page === 'mcp' ? i18n.mcp.title : i18n.workspace.extensions, onBack: () => dispose?.(),
        render(body) {
          dispose?.();
          if (page === 'mcp') dispose = renderMcp(body, actions, id);
          else {
            renderResources(body, actions, id);
            renderPackages(body, ws);
          }
        },
      });
    }
  }

  return { current, open };
}
