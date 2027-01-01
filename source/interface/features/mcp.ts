import { typeClass } from '../atoms/typography.ts';
import type { Actions, LoginEvent, McpChange, McpCommand, McpList } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createActionBar, createButton, createEmptyState, createField, createFormSection, createIconButton,
  createInput, createSegmented, createSelect, createSettingRow, createSpinner, createStatus, createSwitch,
  createTextarea, el, openConfirmDialog,
} from '../components/index.ts';

const text = i18n.mcp;
const modes = Object.entries(text.modes).map(([value, label]) => ({ value, label }));

function serverForm(save: (change: McpChange) => void, cancel: () => void) {
  const form = el('form', 'sense-col');
  const name = createInput();
  const target = createInput();
  const options = createTextarea();
  name.autocapitalize = target.autocapitalize = 'off';
  options.rows = 4;
  options.autocomplete = 'off';
  options.spellcheck = false;
  const address = createField(target, { label: text.command, showLabel: true });
  const extra = createField(options, { label: text.options, showLabel: true });
  const submit = createButton(i18n.prompts.save, { type: 'submit', variant: 'primary' });
  const transport = createSegmented({ label: text.transport, value: 'stdio', options: [
    { value: 'stdio', label: 'Stdio' }, { value: 'http', label: 'HTTP' },
  ], onChange: mode => configure(mode === 'stdio') });
  let stdio: boolean;
  function configure(local: boolean) {
    stdio = local;
    target.value = options.value = '';
    target.placeholder = stdio ? 'npx' : 'https://example.com/mcp';
    options.placeholder = stdio ? '{"args":["-y","example-mcp"]}' : '{"headers":{"Authorization":"Bearer ${TOKEN}"}}';
    extra.setError('');
    address.root.querySelector('label')!.textContent = stdio ? text.command : text.url;
    sync();
  }
  function sync() { submit.disabled = !name.value.trim() || !target.value.trim(); }
  configure(true);
  form.oninput = sync;
  form.onsubmit = event => {
    event.preventDefault();
    if (submit.disabled) return;
    let config: unknown;
    try { config = JSON.parse(options.value.trim() || '{}'); }
    catch { return extra.fail(text.invalid); }
    if (!config || typeof config !== 'object' || Array.isArray(config) || 'url' in config || 'command' in config || 'type' in config) {
      return extra.fail(text.invalid);
    }
    save({ action: 'add', name: name.value.trim(), value: { ...config, [stdio ? 'command' : 'url']: target.value.trim() } });
  };
  form.append(createStatus(text.trust), createField(name, { label: text.name, showLabel: true }).root,
    createSettingRow(text.transport, transport.root), address.root, extra.root, createActionBar({
      right: [createButton(i18n.chat.cancel, { onClick: cancel }), submit], flush: true,
    }));
  return form;
}

export function renderMcp(body: HTMLElement, actions: Actions, id?: string) {
  const host = el('div', 'ui-section sense-col');
  const settings = el('div', 'sense-col');
  const notice = createStatus('');
  const error = createStatus('', true);
  const auth = el('div', 'sense-col');
  host.append(settings, notice, error, auth);
  body.append(host);
  let data: McpList | undefined;
  let controller: AbortController | undefined;
  let disposed = false;

  async function run(work: () => Promise<void>, failure = text.failed) {
    if (settings.inert || disposed) return;
    settings.inert = true;
    settings.ariaBusy = 'true';
    notice.textContent = error.textContent = '';
    try { await work(); }
    catch { error.textContent = failure; }
    finally {
      settings.inert = false;
      settings.ariaBusy = 'false';
      if (!disposed && !settings.querySelector('form')) render();
    }
  }
  const load = (reload = false) => run(async () => { data = await actions.mcp(id, reload); });
  function save(change: McpChange) {
    void run(async () => {
      const result = await actions.changeMcp(change);
      data = { ...result, connections: data?.connections };
      settings.replaceChildren();
      notice.textContent = text.saved;
    }, change.action === 'add' ? text.invalid : text.failed);
  }
  function add() {
    notice.textContent = error.textContent = '';
    const form = serverForm(save, () => { error.textContent = ''; render(); });
    settings.replaceChildren(form);
    form.querySelector('input')?.focus();
  }

  function command(name: string, action: McpCommand) {
    if (!id) return;
    void run(async () => {
      const login = new AbortController();
      controller = login;
      const link = el('a', '', text.authorize);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.hidden = true;
      const prompt = el('div', 'sense-col');
      const cancel = createButton(i18n.chat.cancel, { onClick: () => login.abort() });
      auth.replaceChildren(link, prompt, cancel);
      function onEvent(event: LoginEvent) {
        if (login.signal.aborted) return;
        if (event.type === 'notice') {
          if (event.url && /^https?:\/\//i.test(event.url)) {
            link.href = event.url;
            link.hidden = false;
          }
          if (event.text) notice.textContent = event.text;
        } else if (event.type === 'prompt') {
          const reply = createInput();
          reply.autocomplete = 'off';
          reply.placeholder = event.hint ?? '';
          const submit = createButton(text.submit, { variant: 'primary', disabled: true, async onClick() {
            submit.setLoading(true);
            error.textContent = '';
            try {
              await actions.answer(event.id, reply.value.trim(), login.signal);
              if (reply.isConnected) prompt.replaceChildren();
            } catch { error.textContent = text.failed; }
            finally { submit.setLoading(false); }
          } });
          reply.oninput = () => { submit.disabled = !reply.value.trim(); };
          prompt.replaceChildren(createField(reply, { label: text.callback, showLabel: true }).root, submit);
        }
        auth.scrollIntoView({ block: 'nearest' });
      }
      try { await actions.commandMcp(id, action, name, login.signal, onEvent); }
      catch (cause) { if (!login.signal.aborted) throw cause; }
      finally {
        controller = undefined;
        auth.replaceChildren();
        if (!disposed) data = await actions.mcp(id);
      }
    });
  }

  function render() {
    const addButton = createButton(text.add, { variant: 'primary', icon: 'plus', onClick: add });
    const refresh = createIconButton('refresh', { label: text.refresh, onClick: () => void load() });
    const reload = id ? createButton(text.reload, { onClick: () => void load(true) }) : null;
    settings.replaceChildren(createActionBar({ left: addButton, right: [refresh, reload], wrap: true, flush: true }),
      createStatus(id ? text.live : text.preview));
    if (!data) return;
    if (data.connections === null) settings.append(createStatus(text.unavailable));
    for (const message of data.errors) settings.append(createStatus(message, true));
    const configured = new Map(data.servers.map(server => [server.name, server]));
    const live = new Map(data.connections?.map(server => [server.name, server]));
    const names = new Set([...configured.keys(), ...live.keys()]);
    if (!names.size) settings.append(createEmptyState({ icon: 'server', title: text.empty }));
    for (const name of names) {
      const server = configured.get(name), connection = live.get(name);
      const toggle = server && createSwitch({ label: name, checked: server.enabled, onChange: value => save({ name, action: 'enabled', value }) });
      const state = connection?.state ?? (server?.enabled === false ? text.disabled : id ? text.pending : '');
      const section = createFormSection(name, { actions: toggle?.root,
        subtitle: [server?.transport, state, server?.description].filter(Boolean).join(' · ') });
      if (server) {
        const exposure = createSelect({ label: text.exposure, value: server.exposure, options: modes,
          onChange: value => save({ name, action: 'exposure', value }) });
        section.append(createSettingRow(text.exposure, exposure.root));
      }
      if (connection?.tools.length) {
        const tools = createFormSection(text.tools(connection.tools.length));
        for (const tool of connection.tools) tools.append(createSettingRow(tool.name, el('code', typeClass('code'), tool.exposure), { description: tool.description }));
        section.append(tools);
      }
      const controls = el('div', 'sense-server-actions');
      if (connection) {
        controls.append(createButton(text.reconnect, { onClick: () => command(name, 'reconnect') }));
        if (connection.oauth) for (const action of ['login', 'logout'] as const) {
          controls.append(createButton(text[action], { onClick: () => command(name, action) }));
        }
      }
      if (server) controls.append(createButton(i18n.chat.delete, { variant: 'destructive', onClick: () => openConfirmDialog({
        title: text.remove(name), action: i18n.chat.delete, tone: 'danger', onConfirm: () => save({ action: 'remove', name }),
      }) }));
      section.append(controls);
      settings.append(section);
    }
  }
  settings.append(createSpinner());
  void load();
  return () => { disposed = true; controller?.abort(); };
}
