import type { Actions, Prompt, Appearance, ModelRef, Preferences, Thinking, ViewState } from '../index.ts';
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
  const { enabledModels: availableModels } = actions;
  const { appearance } = preferences;
  let avatarBusy = false;
  let view: ReturnType<typeof mountSettings> | undefined;

  async function changeAppearance(key: 'theme', value: Appearance['theme']) {
    const saving = preferences.update('appearance', key, value);
    applyTheme(value);
    if (!await saving) {
      applyTheme(appearance.theme);
      syncAppearance();
      if (settingsModal.getActive() === 'appearance') settingsModal.refresh();
      showToast(i18n.settings.saveFailed, 'error');
    }
  }

  async function changeAvatar(file: File | null) {
    if (avatarBusy) return;
    avatarBusy = true;
    try {
      const image = file && await encodeAvatar(file).catch(() => null);
      if (file && !image) return showToast(i18n.settings.invalidAvatar, 'error');
      await preferences.setAvatar(image);
      syncProfile();
    } catch (error) {
      if (!file) throw error;
      showToast(i18n.settings.avatarFailed, 'error');
    } finally {
      avatarBusy = false;
      view?.refresh();
    }
  }

  function revealSetting(item: Setting) {
    settingsModal.reveal(item.key ?? item.page!);
  }

  let loadingCatalog: Promise<void> | undefined;
  function loadCatalog(force = true) {
    return loadingCatalog ??= refreshCatalog(force).finally(() => { loadingCatalog = undefined; });
  }
  async function refreshCatalog(force: boolean) {
    if (!await actions.loadCatalog(force)) return;
    syncModel();
    view?.refresh();
  }

  const THINKING_LEVEL_OPTIONS: {value: Thinking; label: string}[] = [
    { value: 'auto', label: i18n.settings.modelDefault },
    { value: 'off', label: i18n.chat.close },
    { value: 'minimal', label: i18n.settings.minimal },
    { value: 'low', label: i18n.chat.low },
    { value: 'medium', label: i18n.chat.medium },
    { value: 'high', label: i18n.chat.high },
    { value: 'xhigh', label: i18n.chat.extraHigh },
    { value: 'max', label: i18n.settings.maximum },
  ];

  const modelGroups = () => catalog.providers.filter(p => p.connected).map(p => ({
    label: p.name,
    items: availableModels(p).map(m => ({
      value: p.id + '/' + m.id,
      levels: m.thinking ? THINKING_LEVEL_OPTIONS.filter(option => option.value !== 'auto' && m.levels.includes(option.value)) : [],
      label: m.name || m.id, ref: { provider: p.id, id: m.id },
    })),
  })).filter(group => group.items.length);
  function composerModel(selection?: ModelRef | null) {
    if (catalog.status === 'loading') return { loading: true };
    if (catalog.status === 'error') return { retry: true, hint: i18n.chat.catalogFailed };
    const groups = modelGroups();
    if (!groups.length) {
      const connected = catalog.providers.filter(p => p.connected);
      const hint = !connected.length ? i18n.errors.noModel
        : connected.some(p => p.models.some(model => model.selected ?? model.enabled)) ? i18n.errors.enabledModelsUnavailable
        : connected.some(p => p.models.length) ? i18n.errors.noEnabledModel : i18n.custom.noModels;
      return { hint };
    }
    const selected = actions.resolveModel(selection);
    const choice = selected && groups.flatMap(group => group.items).find(item =>
      item.ref.provider === selected.provider && item.ref.id === selected.id);
    return { groups, choice, hint: choice ? '' : selection ? i18n.errors.modelUnavailable : i18n.chat.chooseBeforeSend };
  }

  const advancedDefaults = () => ({
    budgets: { minimal: 1024, low: 2048, medium: 8192, high: 16384 },
    transport: 'auto',
    cacheWarming: 'off',
    retryEnabled: true,
    maxRetries: 3,
    baseDelayMs: 1000,
    httpIdleTimeoutMs: 120000,
  });
  const advancedState = advancedDefaults();

  const settingsModal = createNavigationModal({
    title: i18n.chat.systemSettings, compact,
    onLeave() { view?.dispose(); view = undefined; },
    categories: categories.map(category => {
      const matches = searchableSettings.filter(item => item.catId === category.id);
      return {
        ...category,
        keywords: matches.map(item => item.title),
        onSearch(query) {
          const hit = matches.find(item => item.title.toLowerCase() === query)
            || matches.find(item => item.title.toLowerCase().includes(query));
          if (hit) revealSetting(hit);
        },
      };
    }),
    confirmDiscard: confirmDiscardChanges,
    renderContent(content, id) {
      if (view) {
        view.refresh();
        return;
      }
      if (['general', 'voice', 'about'].includes(id)) return;
      view = mountSettings(content, id, {
        modal: settingsModal, preferences, actions, catalog, workspaces,
        syncCatalog: syncModel, syncAppearance, syncProfile, loadCatalog, changeAppearance, changeAvatar,
        pickImage(onSelect) {
          const picker = document.createElement('input');
          picker.type = 'file'; picker.accept = 'image/*';
          picker.onchange = () => { if (picker.files?.[0]) onSelect(picker.files[0]); };
          picker.click();
        }, confirm: openConfirmDialog, confirmLogout, showHistory, advancedState, advancedDefaults,
        openProjectPrompt: prompt => openPromptPage(settingsModal, 'project', actions, prompt, showToast),
        notify: message => showToast(message, 'error'),
      });
    },
  });

  const openSettingsCategory = async (id?: string, page?: string, prompt?: Prompt) => {
    if (id && !await settingsModal.select(id)) return false;
    settingsModal.open();
    if (page === archiveEntry.page) showHistory();
    else if (prompt) openPromptPage(settingsModal, page === systemPromptEntry.page ? 'system' : 'project', actions, prompt, showToast);
    else if (page) workspaces.open(page, settingsModal);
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
