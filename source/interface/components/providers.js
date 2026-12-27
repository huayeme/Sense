import { translate } from '/i18n.js';
import { esc, saveState } from './common.js';

/** @import { AuthorizationStep, ButtonAction, Dispatch, SubmitIntent, FormFields, Field } from '../index.js' */

const paths = {
  sliders:
    '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  verified: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-8 16-8 16 0"/>',
  key: '<circle cx="8" cy="16" r="5"/><path d="M11.5 12.5 21 3m-3 3 3 3m-6 0 3 3"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
  browser: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20M6 6.5h.1M9 6.5h.1"/>',
  deviceCode: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  copyCode:
    '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  edit: '<path d="m4 20 1-5L17 3l4 4L9 19l-5 1Z"/>',
  disconnect: '<path d="m4 4 16 16M10 6l1-1a5 5 0 0 1 7 7l-1 1M6 10l-1 1a5 5 0 0 0 7 7l1-1"/>',
  search: '<circle cx="10.6" cy="10.6" r="7.1"/><path d="m16 16 5 5"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  server: '<path d="M4 5h16v6H4zm0 8h16v6H4zm3-5h1m-1 8h1"/>',
  external: '<path d="M13 4h7v7m0-7L10 14m-1-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
};
const icon = (id, title = '') =>
  `<svg class="i ${id === 'arrow' ? 'arrow' : 'icon-' + id}" viewBox="0 0 24 24"><title>${title}</title>${paths[id]}</svg>`;
/** @param {ButtonAction | "parentProvider" | "quickConnect" | "sheetBack" | "sheetClose" | "copyDevice" | "accountTab" | "keyTab"} action */
const button = (action, content, cls = 'btn', value = '', label = '') =>
  `<button type="button" data-action="${action}" data-value="${esc(value)}" class="${cls}" ${label ? 'aria-label="' + esc(label) + '"' : ''}>${content}</button>`;
const fmt = (n) =>
  !n
    ? '—'
    : n % 1000000 === 0
      ? `${n / 1000000}M`
      : n % 1000 === 0
        ? `${n / 1000}K`
        : n.toLocaleString('en-US');

export function logo(p) {
  let name = p.id.replace(/-cn$/, '');
  if (name.startsWith('qwen-')) name = 'qwen-token-plan';
  if (name.startsWith('xiaomi-')) name = 'xiaomi';
  if (name === 'opencode-go') name = 'opencode';
  if (name === 'zai-coding') name = 'zai';
  if (name === 'cloudflare-ai-gateway') name = 'cloudflare-workers-ai';
  if (p.custom || name === 'radius' || !/^[a-z0-9-]+$/.test(name))
    return `<span class="logo">${icon('server')}</span>`;
  return `<span class="logo ${name}"><img src="/icons/${name}.svg" alt=""></span>`;
}

/** @template T @param {T | null} element @returns {T} */
function required(element) {
  if (!element) throw new Error('Missing view element');
  return element;
}

/** @param {Dispatch} dispatch */
export function createView(dispatch) {
  let language = 'zh-CN';
  const t = (key) => translate(language, key);
  const main = required(document.querySelector('#provider-content'));
  const modal = required(document.querySelector('#provider-form'));
  const pane = required(document.querySelector('#prefs'));
  const notice = required(document.querySelector('#provider-page [role=status]'));
  const settings = required(document.querySelector('#settings'));
  let authStep;
  const heading = required(document.querySelector('#provider-heading'));
  let provider,
    sheet = false,
    parentSheet = '',
    quick = false,
    targetModel = '',
    group = 'chat';
  // Form drafts are page-local. Never put inputs, keys or authorization steps in history or storage.
  const drafts = new Map();
  /** @type {{ action: string, value: string, key: string } | undefined} */
  let editing, resume;
  let dirty = false;
  let current,
    directoryTop = 0,
    detailTop = 0,
    saving = false;
  const media = (input) => input?.map((v) => t(v === 'image' ? 'picture' : 'text')).join(' / ') || '—';
  const keyLabel = (p) => p.credentialType ?? 'key';
  const authNotice = (p) => (p.notice ? `<p class="policy">${t(p.notice)}</p>` : '');
  const empty = () => `<div class="empty">${t('empty')}</div>`;
  const search = (value, label) =>
    `<label class="search">${icon('search')}<input type="search" autocomplete="off" aria-label="${t(label)}" placeholder="${t(label)}" data-search="filter" value="${esc(value)}"></label>`;

  function titleBar(title = '') {
    const crumb = button('overview', t('title'), 'crumb') + icon('arrow');
    const name = provider ? esc(provider.name) : '';
    const path = title && provider ? button('parentProvider', name, 'crumb') + icon('arrow') : '';
    const manage =
      !title && (provider?.connection || provider?.custom)
        ? button('manageConnection', icon('sliders') + t('manage'), 'btn compact')
        : '';
    heading.innerHTML = `<div id="trail">${title || provider ? crumb + path : ''}<h1>${!title && provider ? logo(provider) : ''}<span class="clip">${title || name || t('title')}</span></h1></div>${manage}`;
  }
  function directory({ visible, filter }) {
    /** @type {string[][]} */ const groups = [[], []];
    const q = filter.trim().toLowerCase();
    const match = (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
    for (const p of visible) {
      const hits = match(p) ? [] : p.models.filter(match);
      const count = hits.length
        ? `${hits.length} ${t('matches')}`
        : p.connection
          ? `${t('enabled')} ${p.models.filter((m) => m.enabled).length} / ${p.models.length}`
          : `${p.models.length} ${t('models')}`;
      const hint = hits.length ? `<span class="hint">${esc(hits.map((m) => m.name).join('、'))}</span>` : '';
      const brand = `${logo(p)}<span class="clip">${esc(p.name)}${hint}</span>`;
      const options = [p.oauth && ['user', 'signIn'], p.key && ['key', keyLabel(p)]].filter(Boolean);
      const state = p.connection
        ? `<span class="state good">${icon('verified')}${t('connected')}</span>`
        : `<span class="auth-options">${options.map(([symbol, key]) => `<span>${icon(symbol)}${t(key)}</span>`).join('')}</span>`;
      const browse = p.connection || !options.length;
      const identity = browse
        ? `<span class="identity">${brand}</span>`
        : button('provider', brand + `<span class="browse">${icon('arrow')}</span>`, 'identity', p.id);
      const action = t(browse ? 'manageModels' : 'connectNow');
      const control = button(
        browse ? 'provider' : 'quickConnect',
        action,
        'btn quick',
        p.id,
        action + ' ' + p.name
      );
      groups[p.connection || p.custom ? 0 : 1].push(
        `<div class="provider">${identity}<div class="info">${state}<span class="count">${count}</span></div>${control}</div>`
      );
    }
    return (
      groups
        .map((items, i) =>
          items.length
            ? `<section class="catalog-section"><h2 class="caption">${t(i ? (groups[0].length ? 'others' : 'all') : 'configured')}<small>${items.length}</small></h2>${items.join('')}</section>`
            : ''
        )
        .join('') || empty()
    );
  }
  const specs = {
    chat: ['context', 'maxOutput', 'input', 'thinking'],
    image: ['input', 'output'],
    classifier: ['context', 'input'],
  };
  /** @param {import('../index.js').ViewState} state */
  function rows({ models, group, current: p }) {
    if (!models.length) return empty();
    return models
      .map((m) => {
        const facts = {
          context: fmt(m.context),
          maxOutput: fmt(m.maxOutput),
          input: media(m.input),
          output: media(m.output),
          thinking: m.thinking.some((level) => level !== 'off')
            ? m.thinking
                .map((level) => `<span class="level">${t(level)}</span>`)
                .join(language === 'en' ? ', ' : '、')
            : '—',
        };
        const values = specs[group]
          .map((key) => `<span class="spec"><small>${t(key)}</small>${facts[key]}</span>`)
          .join('');
        const actions =
          m.manual && group === 'chat'
            ? `<div class="model-actions">${button('editModel', t('editModel'), 'btn compact', m.id)}${button('dropModel', t('dropModel'), 'btn compact danger-action', m.id)}</div>`
            : '';
        const toggle = p?.connection
          ? `<input class="toggle" type="checkbox" role="switch" aria-label="${t('enabled')} ${esc(m.id)}" data-model-id="${esc(m.id)}" ${m.enabled ? 'checked' : ''}>`
          : button('connect', icon('lock'), 'lock', m.id, t('connectAndEnable') + ' ' + m.name);
        return `<div class="grid model model-item ${group}">
        <div class="model-title model-name"><strong>${esc(m.name)}</strong>${m.id === m.name ? '' : `<code>${esc(m.id)}</code>`}</div>
        ${values}${toggle}${actions}</div>`;
      })
      .join('');
  }
  /** @param {import('../index.js').ViewState} state */
  function groupTabs(state) {
    const tabs =
      state.groups.length > 1
        ? state.groups
            .map(
              (g) =>
                `<button class="btn compact" data-action="group" data-value="${g.type}" aria-pressed="${g.type === state.group}">${t(g.type)}<small>${g.count}</small></button>`
            )
            .join('')
        : '';
    const headings = specs[state.group].map((key) => `<span class="spec">${t(key)}</span>`).join('');
    return `${tabs ? `<div class="tabs">${tabs}</div>` : ''}<div class="grid columns ${state.group}"><span><b>${t(state.group)}</b><small class="count">${state.models.length}</small></span>${headings}<span>${t('enabled')}</span></div>`;
  }
  function addModelButton(state) {
    return state.group === 'chat' && state.current?.canAddModel
      ? button('addModel', icon('plus') + t('addModel'))
      : '';
  }
  function catalog(state) {
    const p = state.current;
    const summary = p.connection
      ? ''
      : `<div class="summary"><span class="state off">${t('notConnected')}</span>${p.key || p.oauth ? button('connect', t('connect'), 'btn primary') : ''}</div>`;
    return `<div class="pinned">${summary}${p.custom ? `<div class="endpoint"><code>${esc(p.url)}</code></div>` : ''}
      <div class="row toolbar">${search(state.filter, 'searchModels')}<span class="add-model">${addModelButton(state)}</span></div>
      <div class="model-head">${groupTabs(state)}</div></div><div class="models">${rows(state)}</div>`;
  }
  function render(state, part) {
    if (part === 'enabled') return;
    group = state.group;
    if (part === 'catalog') {
      const area = required(main.querySelector('.catalog'));
      const groupFocused = area.querySelector('.tabs :focus-visible');
      area.innerHTML = catalog(state);
      if (groupFocused) {
        const selected = area.querySelector('.tabs [aria-pressed=true]');
        if (selected instanceof HTMLButtonElement) selected.focus({ preventScroll: true });
      }
      return;
    }
    const p = state.current;
    if (part === 'filter') {
      pane.scrollTop = 0;
      if (p) {
        required(main.querySelector('.model-head')).innerHTML = groupTabs(state);
        required(main.querySelector('.models')).innerHTML = rows(state);
        required(main.querySelector('.add-model')).innerHTML = addModelButton(state);
      } else required(main.querySelector('.directory')).innerHTML = directory(state);
      return;
    }
    notice.setAttribute('hidden', '');
    if (current !== p?.id) detailTop = 0;
    current = p?.id;
    provider = p;
    // Quick connection keeps the directory visible until authentication succeeds.
    if (quick && p) return;
    titleBar();
    main.innerHTML = p
      ? `<div class="catalog">${catalog(state)}</div>`
      : `<div class="pinned"><div class="row toolbar">${search(state.filter, 'searchProviders')}${button('custom', icon('plus') + t('custom'))}</div></div><div class="directory">${directory(state)}</div>`;
    if (!main.closest('[hidden]')) pane.scrollTop = p ? detailTop : directoryTop;
    if (resume) {
      const { action, value } = resume;
      resume = undefined;
      dialog(action, p, value);
    }
  }
  const field = (name, label, type = 'text', optional = false, placeholder = '') =>
    `<label class="field"><span>${t(label)}${optional ? `<small>${t('optional')}</small>` : ''}</span><input name="${name}" type="${type}" placeholder="${placeholder}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" ${type === 'number' ? 'min="1" step="1"' : ''} ${optional ? '' : 'required'}></label>`;
  const submitButton = () => modal.querySelector(':is(footer, .sheet-actions) > button[type=submit]');
  const footer = (label = '', danger = false) =>
    `<div class="sheet-actions"><div class="error" role="alert" hidden></div>${button('cancel', t('cancel'))}${label ? `<button type="submit" class="btn ${danger ? 'danger-action' : 'primary'}">${t(label)}</button>` : ''}</div>`;
  /** @param {SubmitIntent} intent */
  const form = (intent, content, label) => {
    const editor = ['createProvider', 'updateProvider', 'addModels', 'updateModel'].includes(intent);
    const actions = editor
      ? `<footer><div role="alert" class="error" hidden></div>${button('cancel', t('cancel'))}<button type="submit" class="btn primary">${t(label)}</button></footer>`
      : footer(label, ['removeProvider', 'disconnect', 'removeModel'].includes(intent));
    return `<form data-submit="${intent}" autocomplete="off">${content}${actions}</form>`;
  };
  function modelFields(batch = false) {
    return `<fieldset class="model-fields fieldset editor">
     ${batch ? `<div class="row section-top"><h2>${t('modelName')}</h2><button type="button" class="btn compact danger-action" data-row="remove">${t('removeRow')}</button></div>` : ''}
     <div class="pair title-pair">${field('modelId', 'modelId')}${field('displayName', 'displayName', 'text', true)}</div>
     <div class="pair">${field('contextWindow', 'context', 'number', true, '128000')}${field('maxTokens', 'maxOutput', 'number', true, '16384')}</div>
     <div class="checks row"><label><input name="images" type="checkbox">${t('vision')}</label><label><input name="reasoning" type="checkbox">${t('reasoning')}</label></div></fieldset>`;
  }
  /** @param {'createProvider' | 'addModels'} intent */
  function modelForm(intent, heading = '') {
    return form(
      intent,
      `${heading}<div class="model-list">${modelFields(true)}</div><button type="button" class="btn more" data-row="add">${icon('plus')}${t('anotherModel')}</button>`,
      'save'
    );
  }
  function providerFields(create = false) {
    const url = field('url', 'url', 'url', false, 'https://example.com/v1');
    return `<div class="fieldset provider-fields"><div class="pair title-pair">${field('name', 'name')}
      <sense-dropdown class="field"><label for="provider-protocol">${t('protocol')}</label>
        <select hidden id="provider-protocol" name="protocol">
          <option value="chat">OpenAI Chat Completions</option><option value="responses">OpenAI Responses</option>
          <option value="messages">Anthropic Messages</option><option value="gemini">Google Generative AI</option>
        </select></sense-dropdown></div>
        ${create ? `<div class="pair title-pair">${url}${field('key', 'key', 'password', true)}</div>` : url}</div>`;
  }
  let returnFocus;
  function blockBackground(active) {
    for (const el of settings.querySelectorAll(
      '.rail, header, #provider-content, #provider-page > [role=status]'
    )) {
      if (active) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    }
  }
  function open(title, content, values = {}, asSheet = false) {
    if (!modal.innerHTML) {
      if (current && !quick) detailTop = pane.scrollTop;
      else directoryTop = pane.scrollTop;
      returnFocus = document.activeElement;
    }
    sheet = asSheet;
    modal.removeAttribute('hidden');
    if (sheet) {
      modal.classList.add('overlay');
      blockBackground(true);
      const back = parentSheet
        ? button('sheetBack', icon('back'), 'icon', '', t('back'))
        : provider
          ? logo(provider)
          : '';
      modal.innerHTML = `<div class="sheet auth" role="dialog" aria-modal="true" aria-labelledby="auth-title"><div class="auth-title">${back}<h2 id="auth-title">${title}</h2>${button('sheetClose', icon('close'), 'icon', '', t('close'))}</div>${content}</div>`;
    } else {
      titleBar(title);
      main.setAttribute('hidden', '');
      modal.innerHTML = `<div class="form-fields">${content}</div>`;
    }
    for (const [key, value] of Object.entries(values)) {
      const el = required(modal.querySelector('form')).elements.namedItem(key);
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = value;
      else if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = value ?? '';
    }
    const draft = editing && drafts.get(editing.key);
    dirty = Boolean(draft);
    if (draft) {
      const list = modal.querySelector('.model-list');
      if (list) list.innerHTML = modelFields(true).repeat(draft.count);
      draftControls().forEach((control, i) => {
        if (control instanceof HTMLInputElement && control.type === 'checkbox')
          control.checked = draft.values[i];
        else control.value = draft.values[i];
      });
    }
    saveState(!sheet && dirty ? t('unsaved') : '');
    syncSubmit();
    if (!sheet) pane.scrollTop = draft?.top ?? 0;
    const first =
      modal.querySelector('input:not([type=hidden]),.method,.auth-link') ?? modal.querySelector('.auth-title .icon');
    if (first instanceof HTMLElement && (sheet || !draft)) first.focus({ preventScroll: true });
  }
  function draftControls() {
    return Array.from(modal.querySelectorAll('input:not([type=hidden]),select')).filter(
      (el) => el instanceof HTMLInputElement || el instanceof HTMLSelectElement
    );
  }
  const method = (action, symbol, text) =>
    button(action, `${icon(symbol)}<span class="grow">${text}</span>${icon('arrow')}`, 'btn method');
  const tabs = (p, key) =>
    !p.key || !p.oauth || p.connection
      ? ''
      : `<div class="segment">
    <button type="button" data-action="accountTab" aria-pressed="${!key}">${icon('user')}${t('signIn')}</button>
    <button type="button" data-action="keyTab" aria-pressed="${key}">${icon('key')}${t(keyLabel(p))}</button></div>`;
  function dialog(action, p, value = '') {
    provider = p;
    const name = esc(p?.name ?? '');
    if (['custom', 'editProvider', 'addModel', 'editModel', 'key'].includes(action))
      editing = { action, value, key: JSON.stringify([p?.id, p?.url, action, value]) };
    switch (action) {
      case 'custom':
        return open(
          t('custom'),
          modelForm('createProvider', `<h3>${t('all')}</h3>${providerFields(true)}<h3>${t('addModel')}</h3>`)
        );
      case 'editProvider':
        return open(
          t(action),
          form(
            'updateProvider',
            providerFields() + (p.connection === 'key' ? `<p>${t('changeUrlHint')}</p>` : ''),
            'save'
          ),
          { name: p.name, url: p.url, protocol: p.protocol }
        );
      case 'addModel':
        return open(t(action), modelForm('addModels'));
      case 'editModel': {
        const model = p.models.find((m) => m.type === 'chat' && m.id === value);
        return open(
          t(action),
          form('updateModel', '<input type="hidden" name="originalId">' + modelFields(), 'save'),
          { originalId: model.id, modelId: model.id, ...model.settings }
        );
      }
      case 'dropModel':
        return open(
          t(action),
          form(
            'removeModel',
            `<code>${esc(value)}</code><input type="hidden" name="modelId" value="${esc(value)}">`,
            action
          ),
          {},
          true
        );
      case 'connect':
        if (!p.oauth) return dialog('key', p);
        return open(
          `${t('connectNow')} ${name}`,
          tabs(p, false) + authNotice(p) + method('oauth', 'user', `${t('login')} ${name}`),
          {},
          true
        );
      case 'manageConnection': {
        const methods = [
          p.connection === 'oauth' && method('oauth', 'user', t('again')),
          p.key &&
            method(
              'key',
              'key',
              t(p.connection === 'key' ? 'replaceCredential' : 'useCredential') + ' ' + t(keyLabel(p))
            ),
          p.oauth && p.connection !== 'oauth' && method('oauth', 'user', t('switchLogin')),
          p.custom && method('editProvider', 'edit', t('editProvider')),
        ]
          .filter(Boolean)
          .join('');
        const danger = [
          p.connection &&
            p.connection !== 'local' &&
            button('logout', icon('disconnect') + t('logout'), 'btn danger-action'),
          p.custom && button('dropProvider', t('dropProvider'), 'btn danger-action'),
        ]
          .filter(Boolean)
          .join('');
        return open(
          name,
          `${authNotice(p)}<div class="methods">${methods}</div>${danger ? `<div class="danger">${danger}</div>` : ''}`,
          {},
          true
        );
      }
      case 'key': {
        const fields = p.fields.map((k) => field(k, k)).join('') + field('key', keyLabel(p), 'password');
        return open(
          p.connection ? name : t('connectNow') + ' ' + name,
          tabs(p, true) + form('saveKey', fields, 'save'),
          {},
          true
        );
      }
      case 'logout':
      case 'dropProvider':
        return open(
          `${t(action)} · ${name}`,
          form(action === 'logout' ? 'disconnect' : 'removeProvider', `<p>${t(action + 'Hint')}</p>`, action),
          {},
          true
        );
    }
  }
  /** @param {AuthorizationStep} step */
  function authorize({ url, code, prompt }) {
    const signature = JSON.stringify([url, code, prompt]);
    if (authStep === signature) return;
    authStep = signature;
    const kind = prompt ? `<input type="hidden" name="kind" value="${esc(prompt.kind)}">` : '';
    const title = provider ? esc(provider.name) : t('oauth');
    let content;
    if (prompt?.kind === 'method') {
      const choices = prompt.methods
        .map(
          (method) =>
            `<button class="btn method" type="submit" value="${esc(method)}">${icon(method)}<span class="grow">${t(method)}</span>${icon('arrow')}</button>`
        )
        .join('');
      content = `<form data-submit="answerAuthorization">${kind}<div class="methods">${choices}</div>${footer()}</form>`;
    } else if (prompt?.kind === 'enterpriseDomain') {
      content = form(
        'answerAuthorization',
        kind + field('value', 'enterpriseDomain', 'text', true, esc(prompt.defaultDomain)),
        'confirm'
      );
    } else {
      const copy = prompt?.kind === 'copyCode';
      const device = code
        ? `<div class="device"><code class="grow">${esc(code)}</code>${button('copyDevice', icon('copyCode') + t('copy'), 'btn compact')}</div>`
        : '';
      const link = url
        ? `<a class="auth-link btn" href="${esc(url)}" rel="noopener noreferrer" target="_blank">${t('open')}${icon('external')}</a>`
        : '';
      const answer = prompt
        ? form(
            'answerAuthorization',
            kind + field('value', copy ? 'authorizationCode' : 'paste', 'password'),
            'confirm'
          )
        : footer();
      content =
        device +
        link +
        (!code && !url && !prompt ? `<span class="state pending">${t('wait')}</span>` : '') +
        answer;
    }
    open(title, content, {}, true);
  }
  function close(keep = false) {
    if (editing) {
      if (keep && dirty && !sheet) {
        drafts.set(editing.key, {
          top: pane.scrollTop,
          count: modal.querySelectorAll('fieldset').length,
          values: draftControls().map((el) =>
            el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value
          ),
        });
      } else drafts.delete(editing.key);
    }
    editing = undefined;
    dirty = false;
    saveState();
    authStep = undefined;
    modal.setAttribute('hidden', '');
    modal.replaceChildren();
    main.removeAttribute('hidden');
    if (sheet) {
      blockBackground(false);
      modal.classList.remove('overlay');
    }
    sheet = false;
    parentSheet = '';
    if (!quick) titleBar();
    pane.scrollTop = current && !quick ? detailTop : directoryTop;
    quick = false;
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected)
      returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }
  function error(code) {
    saveState(!sheet && dirty ? t('unsaved') : '');
    const box = modal.querySelector('[role=alert]') ?? notice;
    box.innerHTML = t(code) + (modal.innerHTML ? '' : button('reload', t('retry')));
    box.removeAttribute('hidden');
  }
  function busy(active) {
    saving = active;
    for (const el of settings.querySelectorAll('button,.toggle,#provider-form input,#provider-form select')) {
      if (active && !el.hasAttribute('disabled')) {
        el.setAttribute('data-busy', '');
        el.setAttribute('disabled', '');
      } else if (!active && el.hasAttribute('data-busy')) {
        el.removeAttribute('data-busy');
        el.removeAttribute('disabled');
      }
    }
    submitButton()?.setAttribute('aria-busy', String(active));
    if (!active) syncSubmit();
  }
  function saved(automatic = false) {
    if (automatic) return;
    const id = targetModel;
    targetModel = '';
    if (!id || !provider?.connection) return;
    const toggle = Array.from(main.querySelectorAll('input.toggle')).find(
      (el) => el.getAttribute('data-model-id') === id
    );
    if (toggle instanceof HTMLInputElement && !toggle.checked)
      queueMicrotask(() => {
        if (toggle.isConnected) toggle.click();
      });
  }
  function leaveForm(keep, back = false) {
    const parent = parentSheet,
      returnToList = quick;
    close(keep);
    dispatch('cancel');
    if (back && parent) {
      quick = returnToList;
      dialog(parent, provider);
      return;
    }
    targetModel = '';
    if (returnToList) dispatch('overview');
  }
  function back() {
    if (modal.innerHTML) leaveForm(true, true);
    else if (current) dispatch('overview');
    else if (settings.getAttribute('data-pick') === 'default')
      settings.dispatchEvent(new Event('return-to-default'));
    else return false;
    return true;
  }
  window.addEventListener('pagehide', () => dispatch('pagehide'));
  settings.addEventListener('close', () => {
    if (modal.innerHTML) leaveForm(true);
    if (current) dispatch('overview');
    settings.classList.remove('menu');
  });
  settings.addEventListener('leave-providers', () => {
    if (sheet) leaveForm(true);
    saveState();
  });
  settings.addEventListener('show-providers', () => {
    if (dirty) saveState(t('unsaved'));
  });
  settings.addEventListener('cancel', (e) => {
    if (saving || (!modal.closest('article[hidden]') && back())) e.preventDefault();
  });
  modal.addEventListener('pointerdown', (event) => {
    if (sheet && event.target === modal && !saving) {
      event.preventDefault();
      leaveForm(true);
    }
  });
  document.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest('[data-action]');
    if (!(target instanceof HTMLButtonElement) || saving) return;
    const action = target.dataset.action;
    const value = target.dataset.value ?? '';
    if (action === 'overview') {
      if (target.id === 'settings-back') {
        if (modal.closest('article[hidden]') || !back()) settings.classList.add('menu');
      } else {
        if (modal.innerHTML) leaveForm(true);
        dispatch('overview');
      }
      return;
    }
    if (action === 'parentProvider' || action === 'sheetBack') return back();
    if (action === 'sheetClose') return leaveForm(true);
    if (action === 'cancel') return leaveForm(false, parentSheet === 'manageConnection');
    if (action === 'copyDevice') {
      const code = modal.querySelector('code');
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        target.textContent = t('copied');
      } catch {
        window.getSelection()?.selectAllChildren(code);
      }
      return;
    }
    if (action === 'provider' || action === 'quickConnect') {
      directoryTop = pane.scrollTop;
      quick = action === 'quickConnect';
      await dispatch('provider', value);
      if (quick && current === value) dialog('connect', provider);
      return;
    }
    if (action === 'connect') targetModel = value;
    if (action === 'keyTab' || action === 'accountTab') {
      if (target.getAttribute('aria-pressed') === 'true') return;
      editing = undefined;
      return dialog(action === 'keyTab' ? 'key' : 'connect', provider);
    }
    if (action === 'editProvider' && sheet) close();
    if (sheet && ['key', 'oauth', 'logout', 'dropProvider'].includes(action || ''))
      parentSheet = provider?.connection || provider?.custom ? 'manageConnection' : 'connect';
    if (action === 'group') pane.scrollTop = 0;
    if (action === 'language') {
      if (modal.innerHTML) {
        resume = editing;
        leaveForm(true);
      } else if (current) detailTop = pane.scrollTop;
      else directoryTop = pane.scrollTop;
    }
    dispatch(/** @type {ButtonAction} */ (action), value);
  });
  main.addEventListener('change', async (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.dataset.modelId) return;
    notice.setAttribute('hidden', '');
    if (saving || input.ariaBusy === 'true') {
      input.checked = !input.checked;
      return;
    }
    input.ariaBusy = 'true';
    try {
      if (input.checked && group === 'chat' && settings.hasAttribute('data-pick'))
        await dispatch('useModel', input.dataset.modelId);
      else await dispatch('toggleModel', { modelId: input.dataset.modelId, enabled: input.checked });
    } finally {
      input.ariaBusy = 'false';
    }
  });
  document.addEventListener('input', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.search === 'filter')
      dispatch('filter', event.target.value);
  });
  function syncSubmit() {
    const submit = submitButton();
    if (submit instanceof HTMLButtonElement)
      submit.disabled =
        saving ||
        Array.from(modal.querySelectorAll('input[required]')).some(
          (el) => el instanceof HTMLInputElement && !el.value.trim()
        );
  }
  function markDirty() {
    syncSubmit();
    if (!editing) return;
    dirty = true;
    if (!sheet) saveState(t('unsaved'));
  }
  modal.addEventListener('input', markDirty);
  modal.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest('[data-row]');
    if (!(control instanceof HTMLButtonElement)) return;
    markDirty();
    const list = required(modal.querySelector('.model-list'));
    if (control.dataset.row === 'add') {
      list.insertAdjacentHTML('beforeend', modelFields(true));
      list.lastElementChild?.querySelector('input')?.focus({ preventScroll: true });
      pane.scrollTop = pane.scrollHeight;
    } else if (list.childElementCount > 1) {
      const row = required(control.closest('fieldset'));
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      next?.querySelector('input')?.focus();
    }
    syncSubmit();
  });

  function readFields(elements) {
    /** @type {Record<string, Field>} */
    const fields = {};
    for (const el of elements) {
      if (!el.name) continue;
      if (el.type === 'number') fields[el.name] = el.value === '' ? undefined : el.valueAsNumber;
      else if (el.type === 'checkbox') fields[el.name] = el.checked;
      else fields[el.name] = el.value;
    }
    return fields;
  }
  modal.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const list = form.querySelector('.model-list');
    /** @type {FormFields} */
    const fields = readFields([...form.elements].filter((el) => !list?.contains(el)));
    if (list)
      fields.models = Array.from(list.querySelectorAll('fieldset'), (row) => readFields(row.elements));
    const intent = /** @type {SubmitIntent} */ (form.dataset.submit);
    const { submitter } = /** @type {SubmitEvent} */ (event);
    if (
      intent === 'answerAuthorization' &&
      fields.kind === 'method' &&
      submitter instanceof HTMLButtonElement
    ) {
      fields.value = submitter.value;
    }
    dispatch('submit', { intent, fields });
  });
  return {
    render,
    dialog,
    authorize,
    close,
    error,
    busy,
    saved,
    language() {
      language = language === 'en' ? 'zh-CN' : 'en';
    },
    loading() {
      main.textContent = t('loading');
    },
  };
}
