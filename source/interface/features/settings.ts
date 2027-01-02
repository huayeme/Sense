import type { Actions, Prompt, AppearanceChange, ModelRef, Preferences, ViewState } from '../index.ts';
import { modelGroups } from './model-choices.ts';
import { mountSettings } from '../screens/settings.tsx';
import { openPromptPage } from '../screens/prompts.tsx';
import type { createWorkspaceView } from '../screens/workspace.tsx';
import { i18n } from '../i18n/index.ts';
import { applyTheme, encodeAvatar } from '../preferences.ts';
import { createNavigationModal } from '../screens/navigation.tsx';
import { openConfirmDialog, showToast } from '../screens/feedback.tsx';
import { categories, searchableSettings, archiveEntry, systemPromptEntry, type Setting } from './settings-index.ts';

interface SettingsOptions {
  compact: MediaQueryList;
  workspaces: ReturnType<typeof createWorkspaceView>;
  preferences: Preferences; actions: Actions; catalog: ViewState['catalog'];
  syncModel(): void; syncProfile(): void; syncAppearance(): void;
  confirmDiscardChanges(): Promise<boolean>;
  showHistory(): void; confirmLogout(): void;
}

export function createSettings({
  compact, workspaces, syncModel, preferences, actions, catalog,
  syncProfile, syncAppearance, confirmDiscardChanges, showHistory, confirmLogout,
}: SettingsOptions) {
  const { appearance } = preferences;
  let avatarOperation: 'upload' | 'remove' | undefined;
  const errors = new Map<AppearanceChange[0] | 'avatar', string>();
  const writes = new Map<AppearanceChange[0], Promise<boolean>>();
  let view: ReturnType<typeof mountSettings> | undefined;

  async function changeAppearance(...change: AppearanceChange) {
    function sync() {
      if (change[0] === 'theme') applyTheme(appearance.theme);
      else syncAppearance();
      if (settingsModal.getActive() === 'appearance') settingsModal.refresh();
    }
    const key = change[0];
    const saving = preferences.update('appearance', ...change);
    writes.set(key, saving);
    errors.delete(key);
    sync();
    const saved = await saving;
    if (writes.get(key) !== saving) return;
    writes.delete(key);
    if (!saved) {
      errors.set(key, i18n.settings.saveFailed);
      sync();
    }
  }

  async function changeAvatar(file: File | null) {
    if (avatarOperation) {
      if (!file) throw new Error('BUSY');
      return;
    }
    errors.delete('avatar');
    avatarOperation = file ? 'upload' : 'remove';
    view?.refresh();
    try {
      const image = file && await encodeAvatar(file).catch(() => null);
      if (file && !image) { errors.set('avatar', i18n.settings.invalidAvatar); return; }
      await preferences.setAvatar(image);
      syncProfile();
    } catch (error) {
      if (!file) throw error;
      errors.set('avatar', i18n.settings.avatarFailed);
    } finally {
      avatarOperation = undefined;
      view?.refresh();
    }
  }

  function revealSetting(item: Setting) {
    settingsModal.reveal(item.key ?? item.page!);
  }

  let loadingCatalog: Promise<void> | undefined;
  function loadCatalog(force = true, background = false) {
    return loadingCatalog ??= refreshCatalog(force, background).finally(() => { loadingCatalog = undefined; });
  }
  async function refreshCatalog(force: boolean, background: boolean) {
    if (!await actions.loadCatalog(force, background)) return;
    syncModel();
    view?.refresh();
  }

  function composerModel(selection?: ModelRef | null) {
    if (catalog.status === 'loading') return { loading: true };
    if (catalog.status === 'error') return { retry: true };
    const groups = modelGroups(catalog, actions);
    if (!groups.length) {
      const connected = catalog.providers.filter(p => p.connected);
      const actionLabel = !connected.length ? i18n.chat.connectProvider
        : connected.some(p => p.models.some(model => model.selected ?? model.enabled)) ? i18n.chat.checkModels
        : connected.some(p => p.models.length) ? i18n.chat.enableModel : i18n.chat.configureModel;
      return { actionLabel };
    }
    const selected = actions.resolveModel(selection);
    const choice = selected && groups.flatMap(group => group.items).find(item =>
      item.ref.provider === selected.provider && item.ref.id === selected.id);
    return { groups, choice, actionLabel: !choice && selection ? i18n.chat.reselectModel : undefined };
  }

  const settingsModal = createNavigationModal({
    title: i18n.chat.systemSettings, compact,
    onLeave() { view?.dispose(); view = undefined; },
    categories: categories.map(category => {
      const matches = searchableSettings.filter(item => item.catId === category.id)
        .flatMap(item => [item.title, ...(item.aliases ?? [])].map(title => ({ item, title })));
      return {
        ...category,
        keywords: matches.map(item => item.title),
        onSearch(query) {
          const hit = matches.find(item => item.title.toLowerCase() === query)
            || matches.find(item => item.title.toLowerCase().includes(query));
          if (hit) revealSetting(hit.item);
        },
      };
    }),
    confirmDiscard: confirmDiscardChanges,
    renderContent(content, id) {
      if (view) {
        view.refresh();
        return;
      }
      if (['voice', 'about'].includes(id)) return;
      view = mountSettings(content, id, {
        modal: settingsModal, preferences, actions, catalog, workspaces,
        syncCatalog: syncModel, syncProfile, loadCatalog, changeAppearance, changeAvatar,
        avatarOperation: () => avatarOperation,
        confirm: openConfirmDialog, confirmLogout, showHistory,
        openPrompt: (scope, prompt) => openPromptPage(settingsModal, scope, actions, prompt, showToast),
        preferenceError: key => errors.get(key),
      });
    },
  });

  const openSettingsCategory = async (id?: string, page?: string, prompt?: Prompt) => {
    if (id && !await settingsModal.select(id)) return false;
    settingsModal.open();
    if (page === archiveEntry.page) showHistory();
    else if (prompt) openPromptPage(settingsModal, page === systemPromptEntry.page ? 'system' : 'project', actions, prompt, showToast);
    return true;
  };

  return {
    preparePrompt(page: string, signal: AbortSignal) {
      if (page === systemPromptEntry.page) return actions.readPrompt('system', undefined, signal);
      if (page === 'prompt') return actions.readPrompt('project', undefined, signal);
    },
    settingsModal, openSettingsCategory, composerModel, loadCatalog, revealSetting,
  };
}
