import type { Actions, Prompt, Appearance, Layout, ModelRef, Preferences, Thinking, ViewState } from '../index.ts';
import type { createWorkspaceView } from './workspace.ts';
import type { Setting } from './settings-index.ts';
import { i18n } from '../i18n/index.ts';
import { applyTheme, encodeAvatar } from '../preferences.ts';
import { isModelEnabled, providerSettings } from './providers.ts';
import { unavailable } from '../unavailable.ts';
import {
  createException, createSkeleton, createActionBar,
  createAvatar, createSpinner,
  pickImage,
  createButton, createInput,
  createField,
  createFormSection, createGroup,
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
import { loadPrompt, openPromptPage } from './prompts.ts';
import { categories, mobileCategories, mobileSettings, target, searchableSettings, archiveEntry, systemPromptEntry } from './settings-index.ts';

type Field = ReturnType<typeof createField>;
interface SettingsOptions {
  app: HTMLElement; mobile: Layout | null; workspaces: ReturnType<typeof createWorkspaceView>;
  preferences: Preferences; actions: Actions; catalog: ViewState['catalog'];
  syncModel(): void; syncProfile(): void; syncAppearance(): void;
  confirmDiscardChanges(): Promise<boolean>; renderPrivacy(content: HTMLElement): void;
  showHistory(): void; confirmLogout(): void; closeSidebar(): void;
}

export function createSettings({
  app, mobile, workspaces, syncModel, preferences, actions, catalog,
  syncProfile, syncAppearance, confirmDiscardChanges, renderPrivacy, showHistory, confirmLogout, closeSidebar,
}: SettingsOptions) {
  const entries = mobile ? mobileSettings : searchableSettings;
  const { enabledModels: availableModels } = actions;
  const { profile: profileState, appearance } = preferences;
  let avatarBusy = false;

  async function changeAppearance(...args: {[K in Exclude<keyof Appearance, 'reading'>]: [K, Appearance[K]]}[Exclude<keyof Appearance, 'reading'>]) {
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
    } catch (error) {
      if (!file) throw error;
      showToast(i18n.settings.avatarFailed, 'error');
    } finally {
      avatarBusy = false;
      const active = settingsModal.getActive();
      if (mobile) mobileView?.refresh();
      else if (!active || active === 'general') settingsModal.refresh();
    }
  }

  function revealSetting(item: Setting) {
    const key = item.key ?? item.page!;
    if (mobile && loadingPage) pendingFocus = key;
    else settingsModal.reveal(key);
  }

  let pendingDefault: ModelRef | undefined;
  function syncCatalog() {
    if (!pendingDefault && catalog.status === 'ready') {
      defaultModelState.provider = catalog.defaultModel?.provider ?? '';
      defaultModelState.model = catalog.defaultModel?.id ?? '';
    }
    syncModel();
  }
  let loadingCatalog: Promise<void> | undefined;
  function loadCatalog(force = true) {
    return loadingCatalog ??= refreshCatalog(force).finally(() => { loadingCatalog = undefined; });
  }
  async function refreshCatalog(force: boolean) {
    const active = () => settingsModal.isOpen() && settingsModal.getActive() === 'models';
    const restore = !mobile && active() ? settingsModal.showPlaceholder(modelsPlaceholder()) : undefined;
    try {
      if (!await actions.loadCatalog(force)) return;
      syncCatalog();
      if (mobile) { mobileView?.refresh(); return; }
      if (settingsModal.getActive() === 'models' && !catalog.refreshFailed) {
        // A newer visit may already be editing the directory. Update data in place.
        if (defaults?.parentElement) {
          providerDirectory?.refreshResults();
          refreshDefaults();
        } else settingsModal.refresh();
      }
    } finally { restore?.(); }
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
  };
  let savingThinking = false;

  const modelGroups = () => catalog.providers.filter(p => p.connected).map(p => ({
    label: p.name,
    items: availableModels(p).map(m => ({
      value: p.id + '/' + m.id, providerId: p.id,
      levels: m.thinking ? THINKING_LEVEL_OPTIONS.filter(option => option.value !== 'auto' && m.levels.includes(option.value)) : [],
      label: m.name || m.id, ref: { provider: p.id, id: m.id },
    })),
  })).filter(group => group.items.length);
  function composerModel(selection?: ModelRef | null) {
    if (catalog.status === 'loading') return { loading: true, label: '' };
    if (catalog.status === 'error') return { retry: true, label: i18n.recovery.models, hint: i18n.chat.catalogFailed };
    const groups = modelGroups();
    if (!groups.length) {
      const connected = catalog.providers.filter(p => p.connected);
      const hint = !connected.length ? i18n.errors.noModel
        : connected.some(p => p.models.some(isModelEnabled)) ? i18n.errors.enabledModelsUnavailable
        : connected.some(p => p.models.length) ? i18n.errors.noEnabledModel : i18n.custom.noModels;
      return { label: i18n.chat.configureModel, hint };
    }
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

  let mobileView: ReturnType<typeof import('../mobile/settings.js').mountSettings> | undefined;
  let loadingPage: HTMLElement | undefined, pendingFocus: string | undefined;
  let stylesheet: Promise<void> | undefined;
  function mobileAssets() {
    stylesheet ??= new Promise<void>((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('../mobile/settings.css', import.meta.url).href;
      link.onload = () => resolve();
      link.onerror = () => { link.remove(); stylesheet = undefined; reject(); };
      document.head.append(link);
    });
    return Promise.all([import('../mobile/settings.js'), stylesheet]);
  }
  function leavePage() {
    pendingFocus = loadingPage = undefined;
    mobileView?.dispose();
    mobileView = undefined;
  }
  async function renderMobile(content: HTMLElement, id: string) {
    if (mobileView) {
      content.append(mobileView.host);
      mobileView.refresh();
      return;
    }
    if (['general', 'voice', 'about'].includes(id)) return;
    const host = loadingPage = el('div');
    host.append(createSpinner(i18n.chat.loading));
    content.append(host);
    try {
      const [module] = await mobileAssets();
      if (loadingPage !== host) return;
      host.replaceChildren();
      mobileView = module.mountSettings(host, id, {
        modal: settingsModal, preferences, actions, catalog, workspaces,
        syncCatalog, syncAppearance, syncProfile, loadCatalog, changeAppearance, changeAvatar,
        pickImage, confirm: openConfirmDialog, confirmLogout, showHistory, advancedState, advancedDefaults,
        openProjectPrompt: prompt => openPromptPage(settingsModal, 'project', actions, prompt),
        notify: message => showToast(message, 'error'),
      });
      if (pendingFocus) settingsModal.reveal(pendingFocus);
    } catch {
      if (loadingPage === host) host.replaceChildren(createButton(i18n.mobile.settingsFailed + i18n.ui.separator + i18n.chat.retry,
        { onClick: () => settingsModal.refresh() }));
    } finally { if (loadingPage === host) loadingPage = pendingFocus = undefined; }
  }

  const settingsModal = createNavigationModal({
    title: i18n.chat.systemSettings,
    background: app,
    active: 'general',
    searchPlaceholder: mobile ? i18n.settings.searchSettings : i18n.settings.search,
    onLeave: leavePage,
    categories: (mobile ? mobileCategories : categories).map(category => {
      const matches = entries.filter(item => item.catId === category.id);
      return {
        ...category,
        profile: !mobile && category.id === 'general' ? () => profileState : undefined,
        matches: query => matches.some(item => item.title.toLowerCase().includes(query)),
        onSearch(query) {
          const hit = matches.find(item => item.title.toLowerCase() === query)
            || matches.find(item => item.title.toLowerCase().includes(query));
          if (hit) revealSetting(hit);
        },
      };
    }),
    isDirty: () => !!rootDirty?.(),
    confirmDiscard: confirmDiscardChanges,
    renderContent(content, catId) {
      rootDirty = null;
      if (mobile) { void renderMobile(content, catId); return; }

      if (catId === 'general') {
        const s1 = createGroup();
        target('profile', s1).classList.add('ui-settings-profile');
        const avatar = createAvatar(profileState);
        const pickAvatarBtn = createButton(i18n.settings.changeAvatar, { onClick: () => pickImage(changeAvatar) });
        const clearAvatarBtn = profileState.avatar
          ? createButton(i18n.settings.removeAvatar, {
              variant: 'destructive',
              onClick: () => openConfirmDialog({
                title: i18n.settings.avatarTitle, action: i18n.settings.removeAvatar,
                tone: 'danger', failure: i18n.settings.avatarFailed,
                onConfirm: () => changeAvatar(null),
              }),
            })
          : null;
        const avatarActions = el('div', 'ui-profile-actions');
        avatarActions.append(pickAvatarBtn);
        if (clearAvatarBtn) avatarActions.append(clearAvatarBtn);
        const avatarControls = [avatar.root, avatarActions];

        const nameInput = createInput({ commitOnEnter: true, escapeValue: () => profileState.displayName });
        const nameField = createField(nameInput);
        nameInput.value = profileState.displayName;
        nameInput.maxLength = 128;
        nameInput.onchange = async () => {
          const name = nameInput.value.trim();
          if (!name) return nameField.setError(i18n.settings.emptyName);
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
          target('avatar', createSettingRow(i18n.settings.avatar, avatarControls)),
          target('displayName', createSettingRow(i18n.settings.displayName, nameField.root, { compact: true })),
        );
        content.append(s1);
      } else if (catId === 'appearance') {
        const s = createGroup();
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
          target('theme', createSettingRow(i18n.settings.theme, settingsThemeOpt.root)),
          target('greeting', greetRow.root),
          target('showThinking', thinkRow.root),
          target('toolDetails', createSettingRow(i18n.settings.toolDetails, toolOpt.root)),
        );
        content.append(s);
      } else if (catId === 'models') {
        renderModelsPane(content);
      } else if (catId === 'workspace') {
        workspaces.render(content, settingsModal, returnHome);
      } else if (catId === 'privacy') {
        renderPrivacy(content);
      } else if (catId === 'security') {
        const login = createFormSection(i18n.security.sessions);
        const password = target('change', createFormSection(i18n.security.change));
        const duration = createSelect({
          value: '7', disabled: true,
          options: [7, 30, 90].map(n => ({ value: String(n), label: i18n.security.days(n) }))
            .concat({ value: 'forever', label: i18n.security.forever }),
        });
        const oldPw = createPasswordInput({ disabled: true });
        const oldPwField = createField(oldPw.root);
        const newPw = createPasswordInput({ placeholder: i18n.security.enterNew, disabled: true });
        const newPwField = createField(newPw.root);
        const confirmPw = createPasswordInput({ disabled: true });
        const confirmField = createField(confirmPw.root);
        const logout = createButton(i18n.security.logout, { variant: 'destructive', onClick: confirmLogout });
        target('logout', logout);
        login.append(
          target('duration', createSettingRow(i18n.security.duration, duration.root, { compact: true })),
          target('current', createSettingRow(i18n.security.current, logout)),
        );
        password.append(
          createSettingRow(i18n.security.oldPassword, oldPwField.root),
          createSettingRow(i18n.security.newPassword, newPwField.root),
          createSettingRow(i18n.security.confirm, confirmField.root),
        );
        const updatePassword = createButton(i18n.security.update, { variant: 'primary', disabled: true });
        content.append(login, password);
        password.append(createActionBar({ right: updatePassword }));
      } else if (catId === 'advanced') {
        renderAdvancedPane(content);
      }
    },
  });

  async function returnHome() {
    await settingsModal.requestClose();
    if (!settingsModal.isOpen()) closeSidebar();
  }

  let providerDirectory: ReturnType<typeof providerSettings> | undefined;
  let defaults: HTMLElement | undefined;
  function refreshDefaults() {
    if (!defaults?.parentElement) return;
    const old = defaults;
    defaults = defaultSection();
    old.replaceWith(defaults);
  }
  function renderModelsPane(content: HTMLElement) {
    content.replaceChildren();
    syncModel();

    if (catalog.status !== 'ready') {
      content.append(catalog.status === 'error'
        ? createException('failed', () => loadCatalog(), returnHome)
        : modelsPlaceholder());
      return;
    }
    providerDirectory ??= providerSettings(actions, catalog, settingsModal, syncCatalog, loadCatalog);
    const sections = modelSections();
    defaults = sections[0];
    content.append(providerDirectory.render(), ...sections);
  }

  function modelsPlaceholder() {
    const root = createSkeleton('models');
    for (const section of modelSections()) {
      section.inert = true;
      root.append(section);
    }
    return root;
  }

  function modelSections() {
    return [defaultSection(), compressionSection()];
  }

  function defaultSection() {
    const connectedProviders = catalog.providers.filter(p => p.connected || p.removable);
    async function persistDefault() {
      const { provider, model: id } = defaultModelState;
      if (!id) return;
      const choice = pendingDefault = { provider, id };
      try { await actions.saveDefault(choice); }
      catch {
        if (pendingDefault === choice) showToast(i18n.custom.defaultFailed, 'error');
      } finally {
        if (pendingDefault === choice) {
          pendingDefault = undefined;
          syncCatalog();
          refreshDefaults();
        }
      }
    }
    const selectable = connectedProviders.filter(p => availableModels(p).length);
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
    const providerRow = target('defaultProvider', createSettingRow(i18n.settings.defaultProvider, defProvider.root));
    s1.append(providerRow);

    let modelRow: HTMLElement | undefined;
    function syncDefaultModel() {
      modelRow?.remove();
      const provider = connectedProviders.find(p => p.id === defaultModelState.provider);
      if (!provider && catalog.status === 'ready') { target('defaultModel', s1); return; }
      delete s1.dataset.settingKey;
      const providerModels = (provider ? availableModels(provider) : []).map(m => ({ value: m.id, label: m.name || m.id }));
      if (!defaultModelState.model) defaultModelState.model = providerModels[0]?.value || '';
      const defModel = createSelect({
        value: defaultModelState.model, fallbackLabel: i18n.models.defaultUnavailable,
        disabled: catalog.readOnly || !providerModels.length,
        options: providerModels.length ? providerModels : [{ value: '', label: i18n.custom.noModels }],
        onChange(next) {
          defaultModelState.model = next;
          persistDefault();
        },
      });
      modelRow = target('defaultModel', createSettingRow(i18n.settings.defaultModel, defModel.root));
      providerRow.after(modelRow);
    }
    syncDefaultModel();

    const levels = composerModel(catalog.defaultModel).choice?.levels ?? [];
    const options = [THINKING_LEVEL_OPTIONS[0], ...levels];
    const currentLevel = () => options.find(o => o.value === preferences.defaultThinking)?.value ?? 'auto';
    const defThinking = createSelect({
      value: currentLevel(), options, disabled: !levels.length || savingThinking,
      async onChange(next) {
        if (savingThinking || next === preferences.defaultThinking) return;
        savingThinking = defThinking.root.disabled = true;
        try {
          await preferences.saveThinking(next);
          syncModel();
        } catch {
          defThinking.setValue(currentLevel());
          showToast(i18n.settings.saveFailed, 'error');
        } finally {
          savingThinking = defThinking.root.disabled = false;
          if (!defThinking.root.isConnected && settingsModal.getActive() === 'models') settingsModal.refresh();
        }
      },
    });
    s1.append(
      target('defaultThinking', createSettingRow(i18n.settings.defaultThinking, defThinking.root)),
      target('systemPrompt', createSettingRow(systemPromptEntry.title, createButton(i18n.custom.edit, {
        async onClick(event) {
          const prompt = await loadPrompt(event.currentTarget as HTMLButtonElement, actions, 'system');
          if (prompt) openPromptPage(settingsModal, 'system', actions, prompt);
        },
      }))),
    );

    return s1;
  }

  function compressionSection() {
    const sCompact = target('compression', createFormSection(i18n.settings.compression));
    const tokenInputs: HTMLInputElement[] = [];
    function tokenRow(label: string, key: 'reserveTokens' | 'keepRecentTokens') {
      const input = createInput({ commitOnEnter: true, escapeValue: () => String(compactionState[key]) });
      const field = createField(input);
      input.inputMode = 'numeric';
      tokenInputs.push(input);
      input.value = String(compactionState[key]);
      input.onchange = () => {
        const n = Number(input.value.trim());
        if (!Number.isSafeInteger(n) || n <= 0) return field.setError(i18n.models.positiveInteger);
        input.value = String(n);
        if (n === compactionState[key]) return;
        input.value = String(compactionState[key]);
        unavailable(i18n.unsupported.compression);
      };
      return target(key, createSettingRow(label, field.root));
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
    sCompact.append(target('autoCompress', compactToggle.root), ...tokenRows);
    syncTokenRows();

    return sCompact;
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
      return target(key, createSettingRow(label, field.root));
    }
    const sBudget = target('thinkingBudget', createFormSection(i18n.settings.thinkingBudget));
    for (const [key, label] of [['minimal', i18n.settings.minimal], ['low', i18n.chat.low], ['medium', i18n.chat.medium], ['high', i18n.chat.high]] as const) {
      sBudget.append(integerRow(label, () => draft.budgets, key, 1));
    }

    const sConn = target('connection', createFormSection(i18n.settings.connection));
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
      target('transport', createSettingRow(i18n.settings.transport, transportSeg.root)),
      target('warmup', createSettingRow(i18n.settings.warmup, cacheSeg.root)),
    );

    const sRetry = target('retryTimeout', createFormSection(i18n.settings.retryTimeout));
    const retryRow = createSwitchRow(i18n.settings.autoRetry, {
      checked: draft.retryEnabled,
      onChange(v) { draft.retryEnabled = v; },
    });
    sRetry.append(
      target('autoRetry', retryRow.root),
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
          if (!input.value.trim() || !Number.isSafeInteger(n) || n < min) {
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

  const openSettingsCategory = async (id?: string, page?: string, prompt?: Prompt) => {
    if (id && !await settingsModal.select(id)) return false;
    if (mobile) void mobileAssets().catch(() => {});
    settingsModal.open();
    if (page === archiveEntry.page) showHistory();
    else if (prompt) openPromptPage(settingsModal, page === systemPromptEntry.page ? 'system' : 'project', actions, prompt);
    else if (page) workspaces.open(page, settingsModal);
    return true;
  };

  return {
    preparePrompt(page: string, button: HTMLButtonElement) {
      if (page === systemPromptEntry.page) return loadPrompt(button, actions, 'system');
      if (page === 'prompt') return loadPrompt(button, actions, 'project');
    },
    settingsModal, openSettingsCategory, composerModel, loadCatalog, revealSetting,
  };
}
