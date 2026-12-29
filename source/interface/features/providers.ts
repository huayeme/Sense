import type { Actions, AuthMethod, Model, ModelDraft, Provider, ProviderChange, ViewState } from '../index.ts';
import type { Modal, PageContext } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createActionBar, createButton, createInput, createEmptyState, createField, createFormSection, createIconButton,
  createPasswordInput, createSearchInput, createSelect, createSettingRow, createSwitch, el,
  entryFailure, createFieldGroup, createFieldList, createModelCard, createKeyValueRow, createProviderLink,
  createDirectoryGroup, createSearchDirectory, createSearchToolbar, createLoginStage, createLoginChoice,
  createRepeatableFields, openPopoverMenu, openConfirmDialog, setSubmitting, setFormActions, showToast,
} from '../components/index.ts';
import { openLogin } from './login.ts';

const text = i18n.providers;
const custom = i18n.custom;
const modelsText = i18n.models;
const keyLabels: Record<string, string> = {
  'amazon-bedrock': i18n.settings.awsCredentials, 'google-vertex': i18n.settings.googleCredentials,
  'github-copilot': text.token, huggingface: text.token,
};
const protocols = [
  { value: 'openai-completions', label: text.completions },
  { value: 'openai-responses', label: text.responses },
  { value: 'anthropic-messages', label: text.messages },
  { value: 'google-generative-ai', label: text.googleGemini },
  { value: 'mistral-conversations', label: text.mistral },
  { value: 'azure-openai-responses', label: text.azure },
  { value: 'bedrock-converse-stream', label: text.bedrock },
  { value: 'google-vertex', label: text.vertex },
];
const prices = [
  ['input', modelsText.inputPrice], ['output', modelsText.outputPrice],
  ['cacheRead', modelsText.cacheRead], ['cacheWrite', modelsText.cacheWrite],
] as const;

function field(label: string, value = '', placeholder = '', numeric?: 'integer' | 'decimal') {
  const input = createInput();
  input.value = value;
  input.placeholder = placeholder;
  input.ariaLabel = label;
  if (numeric) input.inputMode = numeric === 'integer' ? 'numeric' : 'decimal';
  const control = createField(input);
  return { ...control, input };
}

function modelFields(model?: Model, remove?: HTMLButtonElement) {
  const { id = '', name = '', contextWindow, maxTokens, image, thinking, cost } = model ?? {};
  const root = createFormSection(modelsText.info, { actions: remove });
  const idField = field(modelsText.id, id);
  const nameField = field(text.modelName, name, modelsText.nameHint);
  const context = field(modelsText.contextWindow, String(contextWindow ?? ''), '128000', 'integer');
  const output = field(modelsText.maxOutput, String(maxTokens ?? ''), '8192', 'integer');
  const vision = createSwitch({ checked: image, label: modelsText.imageInput });
  const reasoning = createSwitch({ checked: thinking, label: modelsText.reasoning });
  const costs = prices.map(([key, label]) => ({ key, label, ...field(label, String(cost?.[key] ?? ''), '0', 'decimal') }));
  const pricing = createFieldGroup(modelsText.pricing, costs.map(entry => createSettingRow(entry.label, entry.root)));
  root.append(
    createSettingRow(modelsText.id, idField.root),
    createSettingRow(text.modelName, nameField.root),
    createSettingRow(modelsText.contextWindow, context.root),
    createSettingRow(modelsText.maxOutput, output.root),
    createSettingRow(modelsText.imageInput, vision.root),
    createSettingRow(modelsText.reasoning, reasoning.root),
    pricing,
  );
  const values = () => [idField.input.value, nameField.input.value, context.input.value, output.input.value,
    vision.input.checked, reasoning.input.checked, ...costs.map(entry => entry.input.value)];
  const initial = JSON.stringify(values());
  function read(seen: Set<string>): ModelDraft | undefined {
    const modelId = idField.input.value.trim();
    if (!modelId) { idField.fail(modelsText.idRequired); return; }
    if (/\s/.test(modelId)) { idField.fail(modelsText.idWhitespace); return; }
    if (seen.has(modelId)) { idField.fail(modelsText.duplicateId); return; }
    const contextSize = Number(context.input.value.trim() || 128000);
    const outputSize = Number(output.input.value.trim() || 8192);
    if (!Number.isSafeInteger(contextSize) || contextSize < 1) { context.fail(modelsText.positiveInteger); return; }
    if (!Number.isSafeInteger(outputSize) || outputSize < 1) { output.fail(modelsText.positiveInteger); return; }
    const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const entry of costs) {
      const value = Number(entry.input.value.trim());
      if (!Number.isFinite(value) || value < 0) { entry.fail(modelsText.nonNegativeNumber); return; }
      cost[entry.key] = value;
    }
    seen.add(modelId);
    return { id: modelId, name: nameField.input.value.trim() || modelId, contextWindow: contextSize,
      maxTokens: outputSize, image: vision.input.checked, thinking: reasoning.input.checked, cost };
  }
  return { root, read, ready: () => !!idField.input.value.trim(), isDirty: () => initial !== JSON.stringify(values()), focus: () => idField.input.focus() };
}

function batchFields(container: HTMLElement) {
  const { root, rows } = createRepeatableFields(remove => modelFields(undefined, remove), {
    add: text.addModel, remove: modelsText.removeModel,
    title: (index, total) => total === 1 ? modelsText.info : modelsText.numberedModel(index),
  });
  container.append(root);
  return {
    ready: () => rows.length > 0 && rows.every(row => row.ready()),
    isDirty: () => rows.some(row => row.isDirty()),
    read(existing: string[] = []) {
      const seen = new Set(existing), models: ModelDraft[] = [];
      for (const row of rows) {
        const model = row.read(seen);
        if (!model) return;
        models.push(model);
      }
      return models;
    },
  };
}

// selected is the saved switch; enabled also requires runtime availability.
export function isModelEnabled(model: Model) {
  return model.selected ?? model.enabled;
}

function enabledCount(models: Model[]) {
  return text.enabledCount(models.filter(isModelEnabled).length, models.length);
}

function formatTokens(tokens: number) {
  if (tokens >= 1_000_000) return modelsText.millions(Number((tokens / 1_000_000).toFixed(1)));
  if (tokens >= 1_000) return modelsText.thousands(Number((tokens / 1_000).toFixed(1)));
  return String(tokens);
}

export function providerSettings(
  actions: Actions, catalog: ViewState['catalog'], modal: Modal, sync: () => void, reload: () => Promise<void>,
) {
  const lookup = (id: string) => catalog.providers.find(provider => provider.id === id);
  const keyLabel = (p: Provider) => keyLabels[p.id] || text.apiKey;
  const methodLabel = (p: Provider, method: AuthMethod | 'local') =>
    method === 'local' ? text.localConnection : method === 'oauth' ? text.oauthAccount : keyLabel(p);
  let directoryQuery = '';
  let retryProvider: string | undefined;
  const entries = new Map<string, HTMLButtonElement>();
  async function refreshProvider(id: string) {
    await reload();
    retryProvider = catalog.refreshFailed ? id : undefined;
    const row = entries.get(id);
    if (retryProvider && row) entryFailure(row, i18n.chat.catalogFailed, i18n.recovery.models);
    return !catalog.refreshFailed;
  }

  async function change(payload: ProviderChange) {
    await actions.changeProvider(payload);
    sync();
  }

  async function save(submit: ReturnType<typeof createButton>, body: HTMLElement, failure: string, task: () => Promise<void>) {
    submit.setLoading(true);
    setSubmitting(body, true);
    try { await task(); }
    catch {
      showToast(failure, 'error');
      queueMicrotask(() => submit.focus({ preventScroll: true }));
    } finally { submit.setLoading(false); setSubmitting(body, false); }
  }

  async function removeCredential(p: Provider, onUpdate: () => void) {
    if (p.custom) {
      await change({ op: 'save', provider: p.id, name: p.name, protocol: p.protocol!, baseUrl: p.baseUrl!, key: '' });
    } else {
      await actions.logout(p.id);
      sync();
    }
    onUpdate();
    const method = p.connection ?? p.authMode;
    showToast(method === 'oauth' ? text.logoutDone(p.name) : method === 'local' ? text.localDisabled(p.name) : text.removed(p.name));
  }

  function openSignIn(p: Provider, query: string, entry: HTMLButtonElement) {
    const login = i18n.login;
    const oauth = p.supports.includes('oauth');
    const apiKey = p.supports.includes('apikey');
    const accounts: Record<string, string> = {
      openai: 'ChatGPT', 'openai-codex': 'ChatGPT', 'github-copilot': 'GitHub', 'google-ai-ultra': 'Google',
      'kimi-coding': 'Kimi Code', meta: 'Meta', openrouter: 'OpenRouter', radius: 'Radius', xai: 'SuperGrok / X Premium',
    };
    const account = p.id === 'anthropic' ? login.claude : login.signIn(accounts[p.id] || p.name);
    const connected = async () => {
      if (!await refreshProvider(p.id)) return;
      if (lookup(p.id)?.connected && modal.isOpen() && modal.getActive() === 'models') openProvider(p.id, query);
    };
    if (!catalog.readOnly && !p.custom && apiKey && !oauth && ['amazon-bedrock', 'google-vertex'].includes(p.id)) {
      openLogin(actions, modal, p, 'apikey', '', connected, undefined, entry);
      return;
    }
    function stage(keyOnly: boolean, parent?: PageContext) {
      let active: AbortController | undefined;
      modal.pushSubpage({
        title: p.name,
        onBack: () => active?.abort(),
        render(container, ctx) {
          const { root, form } = createLoginStage(p.id, p.name);
          container.append(root);
          async function finish() {
            if (!container.isConnected || !await ctx.back()) return;
            if (parent && !await parent.back()) return;
            await connected();
          }
          function authorize(event: MouseEvent) {
            active = openLogin(actions, modal, p, 'oauth', '', finish, undefined, event.currentTarget as HTMLButtonElement);
          }
          if (catalog.readOnly) {
            form.append(el('p', 't-caption', custom.readOnly));
          } else if (p.custom) {
            const protocol = protocols.find(option => option.value === p.protocol)?.label ?? p.protocol;
            const local = createButton(text.connectLocally, { onClick() {
              void save(local, container, text.connectFailed, async () => {
                await change({ op: 'save', provider: p.id, name: p.name, protocol: p.protocol!, baseUrl: p.baseUrl!, local: true });
                await finish();
              });
            } });
            form.append(el('p', 't-caption', [protocol, p.baseUrl].filter(Boolean).join(i18n.ui.separator)),
              createButton(login.reconnect, { variant: 'primary', onClick: () => openCustom(p, () => {
                if (lookup(p.id)?.connected) void finish();
              }) }), local);
          } else if (!keyOnly && oauth && apiKey) {
            form.append(createLoginChoice('user', account, authorize),
              createLoginChoice('key', login.connectWith(keyLabel(p)), () => stage(true, ctx)));
          } else if (!keyOnly && oauth) {
            form.append(createButton(account, { variant: 'primary', onClick: authorize }));
          } else if (apiKey) {
            const secret = createPasswordInput();
            secret.input.autocomplete = 'off';
            const field = createField(secret.root, { label: keyLabel(p), showLabel: true });
            const submit = createButton(text.connect, { variant: 'primary', onClick() {
              const key = secret.input.value.trim();
              if (!key) return field.fail(text.keyRequired(keyLabel(p)));
              submit.setLoading(true);
              active = openLogin(actions, modal, p, 'apikey', key, finish, () => submit.setLoading(false));
            } });
            secret.input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) submit.click(); };
            form.append(field.root, submit);
          } else {
            form.append(el('p', 't-caption', text.noConnectionMethod));
          }
        },
      });
    }
    stage(false);
  }

  function openConnection(id: string, refresh: () => void) {
    const provider = lookup(id);
    if (!provider) return;
    let active: AbortController | undefined;
    modal.pushSubpage({
      title: text.manageConnection, providerId: id, compact: true,
      onBack() { active?.abort(); refresh(); },
      render(container, ctx) {
        const p = lookup(id);
        if (!p) return;
        const edit = p.custom ? createButton(custom.edit, {
          disabled: catalog.readOnly, onClick: () => openCustom(p, () => {
            if (!container.isConnected) return;
            if (!lookup(id)?.connected) void ctx.back();
            else ctx.rerender();
          }),
        }) : undefined;
        if (edit) edit.dataset.focusKey = 'edit-provider';
        const section = createFormSection(p.name, { actions: edit, subtitle: status(p) });
        if (p.baseUrl) section.append(el('p', 't-caption', p.baseUrl));
        const connectedMethod = p.connection ?? p.authMode;
        const removal = text.removal(p.name, connectedMethod, keyLabel(p));
        const requiresDisconnect = (method: AuthMethod) => p.removable && connectedMethod !== method && connectedMethod !== 'local';
        const canDisconnect = p.removable || (p.custom && (p.connected || p.hasKey));
        if (canDisconnect) {
          const button = createButton(removal.action, {
            variant: 'destructive', disabled: catalog.readOnly,
            onClick: () => openConfirmDialog({
              action: removal.action, tone: 'destructive', failure: text.removeFailed,
              title: removal.title, description: removal.description,
              onConfirm: () => removeCredential(p, () => {
                if (!container.isConnected) return;
                if (!lookup(id)?.connected) void ctx.back();
                else ctx.rerender();
              }),
            }),
          });
          section.append(createSettingRow(text.connection, button));
        }
        if (p.supports.includes('oauth')) {
          const button = createButton(p.connected && connectedMethod === 'oauth' ? text.relogin : text.authorize, {
            icon: 'user', variant: 'primary',
            disabled: catalog.readOnly || requiresDisconnect('oauth'),
            onClick() {
              active = openLogin(actions, modal, p, 'oauth', '', async () => {
                if (!container.isConnected) return;
                if (!await refreshProvider(id)) return;
                if (container.isConnected) ctx.rerender();
              }, undefined, button);
            },
          });
          section.append(createSettingRow(text.oauthAccount, button));
        }
        if (p.supports.includes('apikey') || p.custom) {
          const secret = createPasswordInput({ placeholder: p.hasKey ? text.replaceKey : '' });
          secret.input.autocomplete = 'new-password';
          const control = createField(secret.root);
          secret.input.disabled = catalog.readOnly || requiresDisconnect('apikey');
          const submit = createButton((p.removable || p.hasKey) && connectedMethod === 'apikey' ? text.replaceCredential(keyLabel(p)) : text.connect, {
            icon: 'key', variant: 'primary', disabled: secret.input.disabled, onClick() {
              const key = secret.input.value.trim();
              if (!key) return control.fail(text.keyRequired(keyLabel(p)));
              if (p.custom) {
                void save(submit, container, text.keyFailed, async () => {
                  await change({ op: 'save', provider: id, name: p.name, protocol: p.protocol!, baseUrl: p.baseUrl!, key });
                  if (container.isConnected) ctx.rerender();
                });
              } else {
                submit.setLoading(true);
                active = openLogin(actions, modal, p, 'apikey', key, async () => {
                  if (!await refreshProvider(id)) return;
                  if (container.isConnected) ctx.rerender();
                }, () => submit.setLoading(false));
              }
            },
          });
          secret.input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) submit.click(); };
          section.append(createSettingRow(keyLabel(p), control.root, { fullWidth: true }), createActionBar({ right: submit, wrap: true }));
        }
        if (!p.supports.length && !p.custom) section.append(el('p', 't-caption', text.noConnectionMethod));
        if (p.supports.some(requiresDisconnect)) section.append(el('p', 't-caption', text.switchMethod(removal.action)));
        container.append(section);
        if (p.custom) {
          const remove = createButton(custom.deleteProvider, { variant: 'destructive', disabled: catalog.readOnly,
            onClick: () => openConfirmDialog({
              action: custom.deleteProvider, tone: 'danger', failure: text.deleteFailed,
              title: custom.deleteTitle(p.name), description: custom.deleteWarning,
              async onConfirm() {
                await change({ op: 'remove', provider: id });
                if (container.isConnected) await ctx.back();
              },
            }),
          });
          setFormActions(container, { left: remove });
        }
      },
    });
  }

  function status(p: Provider) {
    const method = p.connection ?? p.authMode ?? (p.hasKey ? 'apikey' : undefined);
    if (p.connected) return method ? i18n.ui.withMeta(text.statusOnline, methodLabel(p, method)) : text.statusOnline;
    return [text.statusOffline, p.supports.map(method => methodLabel(p, method)).join(' / ')].filter(Boolean).join(i18n.ui.separator);
  }

  function openModelEditor(id: string, refresh: () => void, source?: Model) {
    let isDirty = () => false;
    let changed = false;
    modal.pushSubpage({
      onBack() { if (changed) refresh(); },
      title: source?.name || text.addModel, providerId: id, isDirty: () => isDirty(),
      render(container, ctx) {
        const p = lookup(id);
        if (!p || (!p.custom && !p.canAddModels)) return;
        const editor = source && modelFields(source);
        if (editor) container.append(editor.root);
        const batch = !editor && batchFields(container);
        isDirty = () => editor ? editor.isDirty() : !!batch && batch.isDirty();
        const dismiss = async () => { if (container.isConnected) { changed = true; await ctx.back(); } };
        const submit = createButton(i18n.prompts.save, { variant: 'primary', onClick() {
          const existing = p.models.filter(m => m.id !== source?.id).map(m => m.id);
          const model = editor && editor.read(new Set(existing));
          const next = batch ? batch.read(existing) : model && [model];
          if (!next) return;
          void save(submit, container, source ? modelsText.editFailed : modelsText.addFailed, async () => {
            await change({ op: 'models', provider: id, models: next, previousId: source?.id });
            await dismiss();
          });
        } });
        const remove = source ? createButton(modelsText.removeModel, { variant: 'destructive', onClick: () =>
          openConfirmDialog({
            action: modelsText.removeModel, tone: 'danger', failure: modelsText.removeFailed,
            title: modelsText.removeTitle(source.name), description: modelsText.removeDescription(p.name,
              catalog.defaultModel?.provider === id && catalog.defaultModel.id === source.id),
            async onConfirm() {
              await change({ op: 'removeModel', provider: id, modelId: source.id });
              await dismiss();
            },
          }),
        }) : undefined;
        setFormActions(container, { left: remove, submit, isDirty: () => editor ? editor.isDirty() : !!batch && batch.ready() });
      },
    });
  }

  function openCustom(p?: Provider, refresh?: () => void) {
    let isDirty = () => false;
    let changed = false;
    modal.pushSubpage({
      onBack() { if (changed) refresh?.(); },
      title: p ? custom.configure(p.name) : custom.addProvider, providerId: p?.id, isDirty: () => isDirty(),
      render(container, ctx) {
        const section = createFormSection(custom.basic);
        const name = field(custom.providerName, p?.name);
        const url = field(custom.endpoint, p?.baseUrl);
        const key = createPasswordInput({ placeholder: p?.hasKey ? text.configuredKey : custom.optionalKey });
        key.input.autocomplete = 'new-password';
        const protocolOptions = p?.protocol && !protocols.some(option => option.value === p.protocol)
          ? [...protocols, { value: p.protocol, label: p.protocol }] : protocols;
        let protocol = p?.protocol ?? protocols[0].value;
        const scope = el('p', 't-caption', text.credentialsScope);
        function syncScope() {
          const address = url.input.value.trim();
          const normalized = URL.canParse(address) ? new URL(address).href : address;
          scope.hidden = !p || (normalized === p.baseUrl && protocol === p.protocol);
          key.input.placeholder = p?.hasKey && scope.hidden ? text.configuredKey : custom.optionalKey;
        }
        url.input.addEventListener('input', syncScope);
        syncScope();
        const methods = createSelect({ value: protocol, options: protocolOptions, onChange(value) { protocol = value; syncScope(); } });
        section.append(
          createSettingRow(custom.providerName, name.root),
          createSettingRow(custom.protocol, methods.root),
          createSettingRow(custom.endpoint, url.root, { fullWidth: true }),
          createSettingRow(text.apiKey, key.root, { fullWidth: true }),
        );
        if (p) section.append(scope);
        const headers = createFieldList();
        const entries = new Set<{name: ReturnType<typeof field>; value: ReturnType<typeof field>}>();
        const addHeader = createButton(i18n.ui.add, { icon: 'plus', onClick() {
          const header = { name: field(text.headerName, '', text.headerName), value: field(text.headerValue, '', text.headerValue) };
          header.value.input.type = 'password';
          header.value.input.autocomplete = 'new-password';
          const remove = createIconButton('trash', { label: text.removeHeader, variant: 'destructive', onClick() {
            entries.delete(header);
            row.remove();
            addHeader.focus();
          } });
          entries.add(header);
          const row = createKeyValueRow(header.name.root, header.value.root, remove);
          headers.append(row);
          header.name.input.focus();
        } });
        addHeader.ariaLabel = text.addRow;
        function setHeadersEnabled(enabled: boolean) {
          headers.disabled = !enabled;
          addHeader.disabled = !enabled;
        }
        const replace = createSwitch({ label: text.replaceHeaders, checked: !p, onChange: setHeadersEnabled });
        setHeadersEnabled(replace.input.checked);
        const headerSection = createFormSection(text.headers, { actions: addHeader });
        if (p) headerSection.append(createSettingRow(text.replaceHeaders, replace.root));
        if (p?.headerNames?.length) headerSection.append(el('p', 't-caption', text.keptHeaders(p.headerNames.join(i18n.ui.separator))));
        headerSection.append(headers);
        container.append(section, headerSection);
        const batch = !p && batchFields(container);
        isDirty = () => name.input.value !== (p?.name ?? '') || url.input.value !== (p?.baseUrl ?? '') ||
          protocol !== (p?.protocol ?? protocols[0].value) || !!key.input.value || (p ? replace.input.checked : !!entries.size) ||
          !!batch && batch.isDirty();
        const dismiss = async () => { if (container.isConnected) { changed = true; await ctx.back(); } };
        const submit = createButton(i18n.prompts.save, { variant: 'primary', onClick() {
          const providerName = name.input.value.trim();
          const baseUrl = url.input.value.trim();
          if (!providerName) return name.fail(custom.nameRequired);
          if (!baseUrl) return url.fail(custom.endpointRequired);
          const parsed = URL.canParse(baseUrl) ? new URL(baseUrl) : undefined;
          if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
              parsed.search || parsed.hash) return url.fail(custom.invalidEndpoint);
          const models = batch ? batch.read() : undefined;
          if (batch && !models) return;
          let headerValues: {key: string; value: string}[] | undefined;
          if (!p || replace.input.checked) {
            headerValues = [];
            for (const entry of entries) {
              const key = entry.name.input.value.trim(), value = entry.value.input.value.trim();
              if (!key) return entry.name.fail(text.nameRequired);
              if (!/^[!#$%&'*+.^_`|~\dA-Za-z-]+$/.test(key)) return entry.name.fail(text.invalidHeader);
              if (headerValues.some(row => row.key.toLowerCase() === key.toLowerCase())) return entry.name.fail(text.duplicateHeader);
              if (!value) return entry.value.fail(text.valueRequired);
              headerValues.push({ key, value });
            }
          }
          void save(submit, container, p ? text.saveFailed : text.addFailed, async () => {
            await change({ op: 'save', provider: p?.id, name: providerName, protocol, baseUrl,
              key: key.input.value.trim() || undefined, headers: headerValues, models });
            await dismiss();
          });
        } });
        setFormActions(container, { submit, isDirty: () => p ? isDirty() :
          !!name.input.value.trim() && !!url.input.value.trim() && !!batch && batch.ready() });
      },
    });
  }

  function openProvider(id: string, startingQuery = '') {
    const provider = lookup(id);
    if (!provider) return;
    let query = startingQuery, toggling = false;
    let filter = 'all';
    modal.pushSubpage({
      title: () => lookup(id)?.name ?? provider.name, providerId: id,
      render(container, ctx) {
        const p = lookup(id);
        if (!p) return;
        const rerender = () => {
          if (!container.isConnected) return;
          if (!lookup(id)?.connected) void ctx.back();
          else ctx.rerender();
        };
        const panel = el('section', 'ui-model-catalog');
        const list = el('div', 'ui-model-list');
        const options = [
          { value: 'all', label: text.allModels },
          { value: 'active', label: text.connectedModels },
          { value: 'vision', label: modelsText.imageInput },
          { value: 'reasoning', label: modelsText.reasoning },
          { value: 'manual', label: text.manualModel },
        ];
        const filterButton = createIconButton('sliders', { label: modelsText.filter, popup: 'listbox', onClick() {
          openPopoverMenu({ trigger: filterButton, groups: [{ items: options }], value: filter,
            onSelect(item) { filter = item.value; renderModels(); },
          });
        } });
        const search = createSearchInput({
          placeholder: i18n.chat.searchModels, value: query, filter: filterButton,
          onChange(value) { query = value; renderModels(); },
        });
        const controls = el('div', 'ui-model-controls');
        if (p.custom || p.canAddModels) {
          const add = createButton(i18n.ui.add, {
            icon: 'plus', disabled: catalog.readOnly, onClick: () => openModelEditor(id, rerender),
          });
          add.ariaLabel = text.addModel;
          add.dataset.focusKey = 'add';
          controls.append(add);
        }
        const manage = createIconButton('settings', {
          label: text.manageConnection, variant: 'secondary', disabled: catalog.readOnly,
          onClick: () => openConnection(id, rerender),
        });
        manage.dataset.focusKey = 'manage';
        controls.append(manage);
        panel.append(createSearchToolbar(search.root, controls), list);
        container.append(panel);

        function renderModels() {
          const provider = lookup(id);
          if (!provider) return;
          list.replaceChildren();
          const q = query.trim().toLowerCase();
          const matched = provider.models.filter(m => `${m.name} ${m.id}`.toLowerCase().includes(q) &&
            (filter === 'all' || (filter === 'active' && isModelEnabled(m)) || (filter === 'vision' && m.image) ||
             (filter === 'reasoning' && m.thinking) || (filter === 'manual' && (m.manual || provider.custom))));
          const category = options.find(item => item.value === filter)!;
          filterButton.ariaPressed = String(filter !== 'all');
          filterButton.title = filterButton.ariaLabel = i18n.ui.withMeta(modelsText.filter, category.label);
          if (!matched.length) return list.append(createEmptyState({ title: q || filter !== 'all' ? text.noMatches : text.noModels }));
          for (const model of matched) {
            const checked = isModelEnabled(model);
            const toggle = createSwitch({
              label: `${text.enabled} ${model.name}`, checked, disabled: toggling || catalog.readOnly || !provider.connected, async onChange(enabled) {
                if (toggling) return;
                toggling = true;
                const lockToggles = (busy: boolean) => {
                  for (const input of list.querySelectorAll<HTMLInputElement>('input[role="switch"]')) {
                    input.disabled = busy || catalog.readOnly || !provider.connected;
                  }
                };
                const hadFocus = document.activeElement === toggle.input;
                lockToggles(true);
                try {
                  await change({ op: 'enable', provider: id, modelId: model.id, enabled });
                  const current = lookup(id)?.models.find(item => item.id === model.id);
                  if (!current || !toggle.root.isConnected) renderModels();
                  else if (filter === 'active' && !isModelEnabled(current)) {
                    card.remove();
                    if (!list.childElementCount) renderModels();
                  } else {
                    toggle.input.checked = isModelEnabled(current);
                    updateStates(current);
                  }
                } catch {
                  toggle.input.checked = !enabled;
                  showToast(enabled ? modelsText.enableFailed : modelsText.disableFailed, 'error');
                } finally {
                  toggling = false;
                  lockToggles(false);
                  if (hadFocus && document.activeElement === document.body && !container.closest('[hidden]')) {
                    (toggle.root.isConnected ? toggle.input : search.input).focus({ preventScroll: true });
                  }
                }
              },
            });
            const controls: HTMLElement[] = [];
            if (provider.custom || model.manual) {
              const edit = createIconButton('edit', {
                label: custom.configureModel(model.name), disabled: catalog.readOnly,
                onClick: () => openModelEditor(id, rerender, model),
              });
              edit.dataset.focusKey = `edit:${model.id}`;
              controls.push(edit);
            }
            controls.push(toggle.root);
            const capabilities = [{ icon: 'fileText', label: i18n.settings.text }];
            if (model.image) capabilities.push({ icon: 'image', label: i18n.settings.image });
            if (model.thinking) capabilities.push({ icon: 'brain', label: i18n.settings.thinking });
            function updateStates(item: Model) {
              const states = [];
              if (catalog.defaultModel?.provider === id && catalog.defaultModel.id === item.id) states.push(modelsText.default);
              if (isModelEnabled(item) && !item.enabled) states.push(modelsText.unavailable);
              if (item.manual && !provider?.custom) states.push(text.manualModel);
              setStates(states);
            }
            const { card, setStates } = createModelCard({
              name: model.name, id: model.id, controls, capabilities,
              limits: [
                { label: modelsText.context, value: formatTokens(model.contextWindow), exact: model.contextWindow },
                { label: modelsText.maxOutput, value: formatTokens(model.maxTokens), exact: model.maxTokens },
              ],
              prices: prices.map(([key, label]) => {
                const amount = model.cost?.[key];
                return amount != null && Number.isFinite(amount)
                  ? { label, value: modelsText.dollars(amount), unit: modelsText.perMillion }
                  : { label, value: i18n.ui.missing };
              }),
            });
            updateStates(model);
            list.append(card);
          }
        }
        renderModels();
      },
    });
  }

  function render() {
    const search = createSearchInput({ placeholder: text.searchCatalog, value: directoryQuery,
      onChange(value) { directoryQuery = value; showResults(); } });
    const add = createButton(custom.addProvider, { icon: 'plus', disabled: catalog.readOnly, onClick: () => openCustom() });
    add.dataset.focusKey = 'provider-add';
    const { root, results } = createSearchDirectory('provider', createSearchToolbar(search.root, add));

    function showResults() {
      entries.clear();
      results.replaceChildren();
      const q = directoryQuery.trim().toLowerCase();
      const online: HTMLElement[] = [], offline: HTMLElement[] = [];
      for (const p of catalog.providers) {
        const nameMatch = !q || `${p.name} ${p.id}`.toLowerCase().includes(q);
        const hits = nameMatch ? [] : p.models.filter(m => `${m.name} ${m.id}`.toLowerCase().includes(q));
        if (!nameMatch && !hits.length) continue;
        const query = nameMatch ? '' : q;
        const methods = p.supports.map(method => methodLabel(p, method)).join(' / ');
        const detail = hits[0]?.name ?? (p.connected
          ? enabledCount(p.models)
          : methods || (p.custom ? text.apiKey : text.noConnectionMethod));
        const row = createProviderLink(p.id, p.name, detail, () => {
          if (catalog.refreshFailed && retryProvider === p.id) return void refreshProvider(p.id);
          if (p.connected) openProvider(p.id, query);
          else openSignIn(p, query, row);
        });
        entries.set(p.id, row);
        if (catalog.refreshFailed && retryProvider === p.id) entryFailure(row, i18n.chat.catalogFailed, i18n.recovery.models);
        (p.connected ? online : offline).push(row);
      }
      for (const [label, items] of [[text.statusOnline, online], [text.statusOffline, offline]] as const) {
        if (items.length) results.append(createDirectoryGroup(i18n.ui.withMeta(label, String(items.length)), items));
      }
      if (!results.childElementCount) results.append(createEmptyState({ title: q ? custom.noMatches : custom.none }));
    }
    showResults();
    return root;
  }
  return { render };
}
