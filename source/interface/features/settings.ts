import type { Actions, Appearance, Layout, ModelRef, Preferences, Thinking, ViewState } from '../index.ts';
import type { createWorkspaceView } from './workspace.ts';
import type { Setting } from './settings-index.ts';
import { i18n } from '../i18n/index.ts';
import { applyTheme, encodeAvatar } from '../preferences.ts';
import { providerSettings } from './providers.ts';
import { unavailable } from '../unavailable.ts';
import {
  createActionBar,
  createAvatar,
  pickImage,
  createButton, createInput,
  createEmptyState,
  createField,
  createFormSection,
  createNavigationModal,
  createPasswordInput,
  createSegmented,
  createSelect,
  createSettingRow,
  createSwitchRow,
  el,
  openConfirmDialog,
  setFormActions,
  showToast,
} from '../components/index.ts';
import { openPromptPage } from './prompts.ts';
import { searchableSettings, archiveEntry, systemPromptEntry } from './settings-index.ts';

type Field = ReturnType<typeof createField>;
interface SettingsOptions {
  app: HTMLElement; mobile: Layout | null; workspaces: ReturnType<typeof createWorkspaceView>;
  preferences: Preferences; actions: Actions; catalog: ViewState['catalog'];
  syncModel(): void; syncProfile(): void; syncAppearance(): void;
  confirmDiscardChanges(): Promise<boolean>; renderPrivacy(content: HTMLElement): void;
  showHistory(): void; confirmLogout(): void;
}

export function createSettings({
  app, mobile, workspaces, syncModel, preferences, actions, catalog,
  syncProfile, syncAppearance, confirmDiscardChanges, renderPrivacy, showHistory, confirmLogout,
}: SettingsOptions) {
  const { enabledModels } = actions;
  const { profile: profileState, appearance } = preferences;
  let avatarBusy = false;

  async function changeAppearance(...args: {[K in keyof Appearance]: [K, Appearance[K]]}[keyof Appearance]) {
    const [key, value] = args;
    const saving = preferences.update('appearance', ...args);
    if (key === 'theme') applyTheme(value);
    else syncAppearance();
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
    } catch {
      showToast(i18n.settings.avatarFailed, 'error');
    } finally {
      avatarBusy = false;
      const active = settingsModal.getActive();
      if (!active || active === 'general') settingsModal.refresh();
    }
  }

  function revealSetting({ section, title }: Pick<Setting, 'section' | 'title'>) {
    settingsModal.reveal(title, section);
  }

  function syncCatalog() {
    if (catalog.status === 'ready') {
      defaultModelState.provider = catalog.defaultModel?.provider ?? '';
      defaultModelState.model = catalog.defaultModel?.id ?? '';
    }
    syncModel();
  }
  async function loadCatalog(force = true) {
    if (!await actions.loadCatalog(force)) return;
    syncCatalog();
    if (settingsModal.getActive() === 'models') settingsModal.refresh();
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

  const defaultModelState = {
    provider: '',
    model: '',
    thinking: 'auto' as Thinking,
  };
  const draftThinking = () => ({ value: defaultModelState.thinking, levels: THINKING_LEVEL_OPTIONS });

  const modelGroups = () => catalog.providers.filter(p => p.connected).map(p => ({
    label: p.name,
    items: enabledModels(p).map(m => ({
      value: p.id + '/' + m.id, providerId: p.id,
      levels: m.thinking ? THINKING_LEVEL_OPTIONS.filter(option => option.value !== 'auto' && m.levels.includes(option.value)) : [],
      label: m.name || m.id, ref: { provider: p.id, id: m.id },
    })),
  })).filter(group => group.items.length);
  function composerModel(selection?: ModelRef | null) {
    if (catalog.status === 'loading') return { loading: true, label: '' };
    if (catalog.status === 'error') return { label: i18n.custom.reload, hint: i18n.chat.catalogFailed };
    const groups = modelGroups();
    if (!groups.length) return { label: i18n.chat.configureModel,
      hint: catalog.providers.some(p => p.connected) ? i18n.errors.noEnabledModel : i18n.errors.noModel };
    const selected = actions.resolveModel(selection);
    const choice = selected && groups.flatMap(group => group.items).find(item =>
      item.ref.provider === selected.provider && item.ref.id === selected.id);
    return { groups, choice, label: choice?.label || i18n.chat.selectModel,
      hint: choice ? '' : selection ? i18n.errors.modelUnavailable : i18n.chat.chooseBeforeSend };
  }

  const compactionState = {
    enabled: true,
    reserveTokens: 16384,
    keepRecentTokens: 20000,
  };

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
  let rootDirty: (() => boolean) | null;

  const settingsModal = createNavigationModal({
    title: i18n.chat.systemSettings,
    background: app,
    active: 'general',
    searchPlaceholder: mobile ? i18n.settings.searchSettings : i18n.settings.search,
    categories: [
      { id: 'general', label: i18n.settings.general, icon: 'sliders', profile: () => profileState },
      { id: 'appearance', label: i18n.settings.appearance, icon: 'palette', dividerBefore: true, group: i18n.settings.preferencesGroup,
        status: () => i18n.settings[appearance.theme] },
      { id: 'models', label: i18n.settings.models, icon: 'cpu', group: i18n.settings.environmentGroup },
      { id: 'workspace', label: i18n.settings.workspace, icon: 'folder', status: () => workspaces.current.name },
      { id: 'privacy', label: i18n.settings.privacy, icon: 'database', group: i18n.settings.accountGroup },
      { id: 'security', label: i18n.security.title, icon: 'shield' },
      { id: 'advanced', label: i18n.settings.advanced, icon: 'wrench', dividerBefore: true },
    ].map(category => {
      const entries = searchableSettings.filter(item => item.catId === category.id);
      return {
        ...category,
        matches: query => entries.some(item => item.title.toLowerCase().includes(query)),
        onSearch(query) {
          const hit = entries.find(item => item.title.toLowerCase() === query)
            || entries.find(item => item.title.toLowerCase().includes(query));
          if (hit) revealSetting(hit);
        },
      };
    }),
    isDirty: () => !!rootDirty?.(),
    confirmDiscard: confirmDiscardChanges,
    renderContent(content, catId) {
      rootDirty = null;

      if (catId === 'general') {
        const s1 = createFormSection(i18n.settings.profile);
        s1.classList.add('ui-settings-profile');
        const avatar = createAvatar(profileState);
        const pickAvatarBtn = createButton(i18n.settings.changeAvatar, { onClick: () => pickImage(changeAvatar) });
        const clearAvatarBtn = profileState.avatar
          ? createButton(i18n.settings.removeAvatar, {
              variant: 'destructive',
              onClick: () => openConfirmDialog({
                title: i18n.settings.avatarTitle,
                onConfirm: () => changeAvatar(null),
              }),
            })
          : null;
        const avatarControls = [avatar.root, pickAvatarBtn, clearAvatarBtn].filter(item => item !== null);

        const nameInput = createInput({ commitOnEnter: true });
        nameInput.value = profileState.displayName;
        nameInput.maxLength = 128;
        nameInput.onchange = async () => {
          const name = nameInput.value.trim() || i18n.chat.user;
          nameInput.value = name;
          if (name === profileState.displayName) return;
          const saving = preferences.update('profile', 'displayName', name);
          syncProfile();
          avatar.update(profileState);
          if (!await saving) {
            syncProfile();
            avatar.update(profileState);
            if (!settingsModal.getActive() || settingsModal.getActive() === 'general') settingsModal.refresh();
            showToast(i18n.settings.saveFailed, 'error');
          }
        };

        s1.append(
          createSettingRow(i18n.settings.avatar, avatarControls),
          createSettingRow(i18n.settings.displayName, nameInput, { compact: true }),
        );
        content.append(s1);
      } else if (catId === 'appearance') {
        const s = createFormSection(i18n.settings.reading);
        const settingsThemeOpt = createSegmented({
          value: appearance.theme,
          options: [
            { value: 'system', label: i18n.settings.system },
            { value: 'light', label: i18n.settings.light },
            { value: 'dark', label: i18n.settings.dark },
          ],
          onChange: value => changeAppearance('theme', value),
        });
        const greetRow = createSwitchRow(i18n.settings.greeting, {
          checked: appearance.greeting,
          onChange: value => changeAppearance('greeting', value),
        });
        const thinkRow = createSwitchRow(i18n.settings.showThinking, {
          checked: appearance.thinking,
          onChange: value => changeAppearance('thinking', value),
        });
        const toolOpt = createSegmented({
          value: appearance.tools,
          options: [
            { value: 'expanded', label: i18n.settings.expanded },
            { value: 'collapsed', label: i18n.settings.collapsed },
          ],
          onChange: value => changeAppearance('tools', value),
        });
        s.append(
          createSettingRow(i18n.settings.theme, settingsThemeOpt.root),
          greetRow.root,
          thinkRow.root,
          createSettingRow(i18n.settings.toolDetails, toolOpt.root),
        );
        content.append(s);
      } else if (catId === 'models') {
        renderModelsPane(content);
      } else if (catId === 'workspace') {
        workspaces.render(content, settingsModal);
      } else if (catId === 'privacy') {
        renderPrivacy(content);
      } else if (catId === 'security') {
        const login = createFormSection(i18n.security.sessions);
        const password = createFormSection(i18n.security.change);
        const duration = createSelect({
          value: '7', disabled: true,
          options: [7, 30, 90].map(n => ({ value: String(n), label: i18n.security.days(n) }))
            .concat({ value: 'forever', label: i18n.security.forever }),
        });
        const oldPw = createPasswordInput({ disabled: true });
        const oldPwField = createField(oldPw.root);
        const newPw = createPasswordInput({ placeholder: i18n.security.enterNew, disabled: true });
        const newPwField = createField(newPw.root);
        const confirmPw = createPasswordInput({ placeholder: i18n.security.enterConfirm, disabled: true });
        const confirmField = createField(confirmPw.root);
        const logout = createButton(i18n.security.logout, { variant: 'destructive', onClick: confirmLogout });
        login.append(
          createSettingRow(i18n.security.duration, duration.root, { compact: true }),
          createSettingRow(i18n.security.current, logout),
        );
        password.append(
          createSettingRow(i18n.security.oldPassword, oldPwField.root),
          createSettingRow(i18n.security.newPassword, newPwField.root),
          createSettingRow(i18n.security.confirm, confirmField.root),
        );
        const updatePassword = createButton(i18n.security.update, { variant: 'primary', disabled: true });
        content.append(login, password);
        if (mobile) setFormActions(content, { submit: updatePassword });
        else password.append(createActionBar({ right: updatePassword }));
      } else if (catId === 'advanced') {
        renderAdvancedPane(content);
      }
    },
  });

  let providerDirectory: ReturnType<typeof providerSettings> | undefined;
  function renderModelsPane(content: HTMLElement) {
    content.replaceChildren();
    syncModel();

    if (catalog.status !== 'ready') {
      content.append(catalog.status === 'error' ? createButton(i18n.custom.reload, { onClick: () => loadCatalog() }) : el('p', 't-caption', i18n.custom.loading));
      return;
    }
    const connectedProviders = catalog.providers.filter(p => p.connected || p.removable);
    async function persistDefault() {
      const { provider, model: id } = defaultModelState;
      if (!id) return;
      try {
        await actions.saveDefault({ provider, id });
        syncCatalog();
        if (settingsModal.getActive() === 'models') settingsModal.refresh();
      } catch {
        showToast(i18n.custom.defaultFailed, 'error');
        await loadCatalog();
      }
    }
    const selectable = connectedProviders.filter(p => enabledModels(p).length);
    if (!selectable.some(p => p.id === defaultModelState.provider)) {
      defaultModelState.provider = '';
      defaultModelState.model = '';
    }
    const s1 = createFormSection(i18n.settings.defaultModel);
    const defProvider = createSelect({
      value: defaultModelState.provider,
      disabled: catalog.readOnly || !selectable.length,
      options: selectable.length
        ? [...(!defaultModelState.provider ? [{ value: '', label: i18n.custom.chooseProvider }] : []),
          ...selectable.map(p => ({ value: p.id, label: p.name, providerId: p.id }))]
        : [{ value: '', label: connectedProviders.some(p => p.connected) ? i18n.custom.noModels : i18n.custom.noConnected }],
      onChange(next) {
        if (!next || next === defaultModelState.provider) return;
        defaultModelState.provider = next;
        defaultModelState.model = '';
        syncDefaultModel();
        persistDefault();
      },
    });
    const providerRow = createSettingRow(i18n.settings.defaultProvider, defProvider.root);
    s1.append(providerRow);

    let modelRow: HTMLElement | undefined;
    function syncDefaultModel() {
      modelRow?.remove();
      const provider = connectedProviders.find(p => p.id === defaultModelState.provider);
      if (!provider) return;
      const providerModels = enabledModels(provider).map(m => ({ value: m.id, label: m.name || m.id }));
      if (!providerModels.some(m => m.value === defaultModelState.model)) {
        defaultModelState.model = providerModels[0]?.value || '';
      }
      const defModel = createSelect({
        value: defaultModelState.model,
        disabled: catalog.readOnly || !providerModels.length,
        options: providerModels.length ? providerModels : [{ value: '', label: i18n.custom.noModels }],
        onChange(next) {
          defaultModelState.model = next;
          persistDefault();
        },
      });
      modelRow = createSettingRow(i18n.settings.defaultModel, defModel.root);
      providerRow.after(modelRow);
    }
    syncDefaultModel();

    const defThinking = createSelect({
      value: defaultModelState.thinking,
      options: THINKING_LEVEL_OPTIONS,
      onChange(next) {
        defaultModelState.thinking = next;
        syncModel();
      },
    });
    s1.append(
      createSettingRow(i18n.settings.defaultThinking, defThinking.root, { compact: true }),
      createSettingRow(systemPromptEntry.title, createButton(i18n.custom.edit, {
        onClick: () => openPromptPage(settingsModal, 'system', actions),
      })),
    );

    const sCompact = createFormSection(i18n.settings.compression);
    const tokenInputs: HTMLInputElement[] = [];
    function tokenRow(label: string, key: 'reserveTokens' | 'keepRecentTokens') {
      const input = createInput();
      input.inputMode = 'numeric';
      tokenInputs.push(input);
      input.value = String(compactionState[key]);
      input.onchange = () => {
        const n = Number(input.value.trim());
        if (!Number.isInteger(n) || n <= 0) {
          input.value = String(compactionState[key]);
          showToast(i18n.custom.restored(label), 'error');
          return;
        }
        input.value = String(n);
        if (n === compactionState[key]) return;
        input.value = String(compactionState[key]);
        unavailable(i18n.unsupported.compression);
      };
      return createSettingRow(label, input);
    }
    const tokenRows = [tokenRow(i18n.settings.reserveTokens, 'reserveTokens'), tokenRow(i18n.settings.keepTokens, 'keepRecentTokens')];
    function syncTokenRows() {
      for (const input of tokenInputs) input.disabled = !compactionState.enabled;
    }
    const compactToggle = createSwitchRow(i18n.settings.autoCompress, {
      checked: compactionState.enabled,
      onChange(v) {
        compactionState.enabled = v;
        syncTokenRows();
      },
    });
    sCompact.append(compactToggle.root, ...tokenRows);
    syncTokenRows();

    providerDirectory ??= providerSettings(actions, catalog, settingsModal, syncCatalog, loadCatalog);
    content.append(providerDirectory.render(), s1, sCompact);
  }

  function renderAdvancedPane(content: HTMLElement) {
    content.replaceChildren();
    const draft = structuredClone(advancedState);
    const defaults = advancedDefaults();

    type Numeric = string | number;
    const fields: { input: HTMLInputElement; field: Field; min: number; read(): Numeric; write(value: Numeric): void }[] = [];
    function integerRow<K extends string>(label: string, values: () => Record<K, Numeric>, key: K, min = 0) {
      const input = createInput();
      input.inputMode = 'numeric';
      const field = createField(input);
      const read = () => values()[key];
      const write = (value: Numeric) => { values()[key] = value; };
      input.value = String(read());
      input.oninput = () => {
        write(input.value.trim());
      };
      fields.push({ input, field, read, write, min });
      return createSettingRow(label, field.root);
    }
    const sBudget = createFormSection(i18n.settings.thinkingBudget);
    for (const [key, label] of [['minimal', i18n.settings.minimal], ['low', i18n.chat.low], ['medium', i18n.chat.medium], ['high', i18n.chat.high]] as const) {
      sBudget.append(integerRow(label, () => draft.budgets, key, 1));
    }

    const sConn = createFormSection(i18n.settings.connection);
    const transportSeg = createSegmented({
      value: draft.transport,
      options: [
        { value: 'auto', label: i18n.chat.auto },
        { value: 'sse', label: i18n.advanced.sse },
        { value: 'websocket', label: i18n.advanced.webSocket },
      ],
      onChange(v) { draft.transport = v; },
    });
    const cacheSeg = createSegmented({
      value: draft.cacheWarming,
      options: [
        { value: 'off', label: i18n.chat.close },
        { value: 'streaming', label: i18n.advanced.stream },
        { value: 'idle', label: i18n.advanced.idle },
      ],
      onChange(v) { draft.cacheWarming = v; },
    });
    sConn.append(
      createSettingRow(i18n.settings.transport, transportSeg.root),
      createSettingRow(i18n.settings.warmup, cacheSeg.root),
    );

    const sRetry = createFormSection(i18n.settings.retryTimeout);
    const retryRow = createSwitchRow(i18n.settings.autoRetry, {
      checked: draft.retryEnabled,
      onChange(v) { draft.retryEnabled = v; },
    });
    sRetry.append(
      retryRow.root,
      integerRow(i18n.settings.retries, () => draft, 'maxRetries'),
      integerRow(i18n.settings.retryDelay, () => draft, 'baseDelayMs'),
      integerRow(i18n.settings.idleTimeout, () => draft, 'httpIdleTimeoutMs'),
    );

    const snapshot = (state: typeof advancedState) => JSON.stringify(state, (_, value: unknown) => typeof value === 'number' ? String(value) : value);
    rootDirty = () => snapshot(draft) !== snapshot(advancedState);
    const resetBtn = createButton(i18n.advanced.reset, {
      onClick() {
        Object.assign(draft, structuredClone(defaults));
        transportSeg.setValue(draft.transport);
        cacheSeg.setValue(draft.cacheWarming);
        retryRow.input.checked = draft.retryEnabled;
        for (const { input, field, read } of fields) {
          input.value = String(read());
          field.setError('');
        }
        syncActions();
      },
    });
    const saveBtn = createButton(i18n.prompts.save, {
      variant: 'primary',
      onClick() {
        for (const { input, field, min } of fields) {
          const n = Number(input.value);
          if (!input.value.trim() || !Number.isInteger(n) || n < min) {
            field.fail(min ? i18n.models.positiveInteger : i18n.advanced.nonNegativeInteger);
            return;
          }
        }
        for (const { input, read, write } of fields) {
          write(Number(input.value));
          input.value = String(read());
        }
        unavailable(i18n.unsupported.advanced);
      },
    });

    content.append(sBudget, sConn, sRetry);
    const syncActions = setFormActions(content, {
      secondary: resetBtn, submit: saveBtn, isDirty: rootDirty,
      syncSecondary: () => { resetBtn.disabled = snapshot(draft) === snapshot(defaults); },
    });
  }

  const openSettingsCategory = async (id?: string, page?: string) => {
    if (id && !await settingsModal.select(id)) return false;
    settingsModal.open();
    if (page === archiveEntry.page) showHistory();
    else if (page === systemPromptEntry.page) openPromptPage(settingsModal, 'system', actions);
    else if (page) workspaces.open(page, settingsModal);
    return true;
  };

  return {
    settingsModal, openSettingsCategory, composerModel, draftThinking, loadCatalog, revealSetting,
  };
}
