import { translate } from '/i18n.js';
import { esc, saveState } from './common.js';

/** @import { AuthorizationStep, ButtonAction, Dispatch, SubmitIntent, FormFields, Field } from '../index.js' */

const paths = {
  search: '<circle cx="10.6" cy="10.6" r="7.1"/><path d="m16 16 5 5"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  server: '<path d="M4 5h16v6H4zm0 8h16v6H4zm3-5h1m-1 8h1"/>',
  external: '<path d="M13 4h7v7m0-7L10 14m-1-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
};
const icon = (id, title = '') =>
  `<svg class="i ${id === 'arrow' ? 'arrow' : 'icon-' + id}" viewBox="0 0 24 24"><title>${title}</title>${paths[id]}</svg>`;
/** @param {ButtonAction} action */
const button = (action, content, cls = '', value = '') =>
  `<button type="button" data-action="${action}" data-value="${esc(value)}" class="${cls}">${content}</button>`;
const fmt = (n) =>
  !n ? '—' : n % 1000000 === 0 ? `${n / 1000000}M` : n % 1000 === 0 ? `${n / 1000}K` : n.toLocaleString('en-US');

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
  // Form drafts are page-local. Never put inputs, keys or authorization steps in history or storage.
  const drafts = new Map();
  /** @type {{ action: string, value: string, key: string } | undefined} */
  let editing, resume;
  let dirty = false;
  let current,
    directoryTop = 0,
    detailTop = 0,
    saving = false;
  const media = (input) => input?.map((v) => t(v === 'image' ? 'picture' : 'text')).join(' / ') ?? '—';
  const keyLabel = (p) => p.credentialType ?? 'key';
  const authNotice = (p) => (p.notice ? `<p>${t(p.notice)}</p>` : '');
  const empty = () => `<div class="empty">${t('empty')}</div>`;
  const search = (value, label) =>
    `<label class="finder">${icon('search')}<input type="search" autocomplete="off" aria-label="${t(label)}" placeholder="${t(label)}" data-search="filter" value="${esc(value)}"></label>`;
  const status = (p) => t(!p.connection ? 'notConnected' : p.connection === 'key' ? keyLabel(p) : p.connection);
  function directory({ visible, filter }) {
    /** @type {string[][]} */ const groups = [[], []];
    const q = filter.trim().toLowerCase();
    const match = (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
    for (const p of visible) {
      const enabled = p.models.filter((m) => m.enabled).length;
      const count = !match(p)
        ? `${p.models.filter(match).length} ${t('matches')}`
        : enabled
          ? `${t('enabled')} ${enabled} / ${p.models.length}`
          : `${p.models.length} ${t('models')}`;
      const state = p.connection ? `<span class="connected">${status(p)}</span>` : '';
      groups[p.connection || p.custom ? 0 : 1].push(
        button(
          'provider',
          `${logo(p)}<span class="provider-name">${esc(p.name)}</span>${state}<small>${count}</small>${icon('arrow')}`,
          'line',
          p.id
        )
      );
    }
    return (
      groups
        .map((group, i) =>
          group.length
            ? `<h2 class="sub">${t(i ? (groups[0].length ? 'others' : 'all') : 'configured')} <span>${group.length}</span></h2>${group.join('')}`
            : ''
        )
        .join('') || empty()
    );
  }
  function rows({ models, group, current: provider }) {
    if (!models.length) return empty();
    return models
      .map((m) => {
        const facts = [];
        if (group !== 'image') facts.push(['context', fmt(m.context)]);
        if (group === 'chat') facts.push(['maxOutput', fmt(m.maxOutput)]);
        facts.push(['input', media(m.input)]);
        if (group === 'image') facts.push(['output', media(m.output)]);
        if (group === 'chat' && m.thinking.some((level) => level !== 'off'))
          facts.push(['thinking', m.thinking.map((level) => `<span>${t(level)}</span>`).join(' / ')]);
        const specs = facts.map(([key, value]) => `<div class="${key}"><dt>${t(key)}</dt><dd>${value}</dd></div>`);
        const actions =
          m.manual && group === 'chat'
            ? button('editModel', t('editModel'), 'linkbtn', m.id) +
              button('dropModel', t('dropModel'), 'linkbtn danger', m.id)
            : '';
        return `<div class="model-item">
          <div class="model-name"><b>${esc(m.name)}</b>${m.id !== m.name ? `<code>${esc(m.id)}</code>` : ''}</div>
          <input class="toggle" type="checkbox" role="switch" aria-label="${t('enabled')} ${esc(m.id)}" data-model-id="${esc(m.id)}" ${m.enabled ? 'checked' : ''}>
          ${group === 'chat' && provider?.connection ? button('useModel', t(m.enabled ? 'useModel' : 'enableAndUse'), 'btn use-model', m.id) : ''}
          <dl class="facts">${specs.join('')}</dl>${actions ? `<div class="model-actions">${actions}</div>` : ''}
        </div>`;
      })
      .join('');
  }
  function groupTabs(state) {
    return state.groups
      .map((g) =>
        button('group', `${t(g.type)} <small>${g.count}</small>`, g.type === state.group ? 'active' : '', g.type)
      )
      .join('');
  }
  function addModelButton(state) {
    return state.group === 'chat' && state.current?.canAddModel
      ? button('addModel', icon('plus') + t('addModel'), 'btn')
      : '';
  }
  function catalog(state) {
    return `<div class="sticky">
      <div id="connection">${identity(state.current)}</div>
      <div class="inline-slot"></div>
      <div class="bar">${search(state.filter, 'searchModels')}<span class="add-model">${addModelButton(state)}</span></div>
      <div class="tabs">${groupTabs(state)}</div>
    </div><div class="models">${rows(state)}</div>`;
  }
  function identity(p, managing = false) {
    const methods = [
      p.oauth && button('oauth', t(p.connection === 'oauth' ? 'again' : 'signIn'), 'btn'),
      p.key && button('key', t(p.connection === 'key' ? 'replaceCredential' : 'useCredential') + ' ' + t(keyLabel(p)), 'btn'),
    ].filter(Boolean).join('');
    const controls = p.connection || p.custom
      ? `<button type="button" data-action="manageConnection" class="btn" aria-expanded="${managing}">${t('manage')}${icon('down')}</button>`
      : `<div class="methods">${methods}</div>`;
    const actions = managing ? [
      methods,
      p.custom && button('editProvider', t('editProvider'), 'btn'),
      p.connection && p.connection !== 'local' && button('logout', t('logout'), 'btn danger'),
      p.custom && button('dropProvider', t('dropProvider'), 'btn danger'),
    ].filter(Boolean).join('') : '';
    return `<div class="who">
      <button type="button" data-action="overview" class="crumb" aria-label="${t('title')}" title="${t('title')}">${icon('back')}</button>
      ${logo(p)}<div class="grow"><strong>${esc(p.name)}</strong><small class="${p.connection ? 'connected' : ''}">${status(p)}</small></div>
      ${controls}
      ${p.custom ? `<code class="endpoint">${esc(p.url)}</code>` : ''}
    </div>${actions ? `<div class="manage-actions">${actions}</div>` : ''}${!p.connection || managing ? authNotice(p) : ''}`;
  }
  function render(state, part) {
    if (part === 'enabled') return;
    if (part === 'catalog') {
      const area = required(main.querySelector('.catalog'));
      if (modal.innerHTML) {
        const list = area.querySelector('.models');
        if (list) list.innerHTML = rows(state);
      } else area.innerHTML = catalog(state);
      return;
    }
    const p = state.current;
    if (part === 'filter') {
      pane.scrollTop = 0;
      if (p) {
        // Preserve the input, caret and IME composition while updating matches.
        required(main.querySelector('.tabs')).innerHTML = groupTabs(state);
        required(main.querySelector('.models')).innerHTML = rows(state);
        required(main.querySelector('.add-model')).innerHTML = addModelButton(state);
      } else required(main.querySelector('.directory')).innerHTML = directory(state);
      return;
    }
    notice.setAttribute('hidden', '');
    if (current !== p?.id) detailTop = 0;
    current = p?.id;
    main.innerHTML = p
      ? `<div class="catalog">${catalog(state)}</div>`
      : `<div class="bar sticky">${search(state.filter, 'searchProviders')}${button('custom', icon('plus') + t('custom'), 'btn')}</div><div class="directory">${directory(state)}</div>`;
    if (!main.closest('[hidden]')) pane.scrollTop = p ? detailTop : directoryTop;
    if (resume) {
      const { action, value } = resume;
      resume = undefined;
      dialog(action, p, value);
    }
  }
  const field = (name, label, type = 'text', optional = false, placeholder = '') =>
    `<label class="field">${t(label)}${optional ? `<small>${t('optional')}</small>` : ''}<input name="${name}" type="${type}" placeholder="${placeholder}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" ${type === 'number' ? 'min="1" step="1"' : ''} ${optional ? '' : 'required'}></label>`;
  const footer = (label = '', extra = '') =>
    `<footer><div role="alert" hidden></div>${extra}${button('cancel', t('cancel'))}${label ? `<button type="submit" class="dark">${t(label)}</button>` : ''}</footer>`;
  /** @param {SubmitIntent} intent */
  const form = (intent, content, label, extra = '') =>
    `<form data-submit="${intent}" autocomplete="off">${content}${footer(label, extra)}</form>`;

  function modelFields(batch = false) {
    return `<fieldset class="model-fields">
      <div class="pair">${field('modelId', 'modelId')}${field('displayName', 'displayName', 'text', true)}</div>
      <div class="pair">${field('contextWindow', 'context', 'number', true, '128000')}${field('maxTokens', 'maxOutput', 'number', true, '16384')}</div>
      <div class="checks"><label class="option"><input name="images" type="checkbox">${t('vision')}</label>
      <label class="option"><input name="reasoning" type="checkbox">${t('reasoning')}</label>
      ${batch ? `<button type="button" data-row="remove">${t('removeRow')}</button>` : ''}</div></fieldset>`;
  }

  /** @param {'createProvider' | 'addModels'} intent */
  function modelForm(intent, heading = '') {
    const list = `<div class="model-list">${modelFields(true)}</div>`;
    const more = `<button type="button" data-row="add">${icon('plus')}${t('anotherModel')}</button>`;
    return form(intent, heading + list, 'save', more);
  }

  function providerFields() {
    return (
      `<div class="provider-fields"><div class="pair">${field('name', 'name')}
      <sense-dropdown class="field"><label for="provider-protocol">${t('protocol')}</label>
        <select id="provider-protocol" name="protocol">
          <option value="chat">OpenAI Chat Completions</option><option value="responses">OpenAI Responses</option>
          <option value="messages">Anthropic Messages</option><option value="gemini">Google Generative AI</option>
        </select>
      </sense-dropdown></div>` +
      field('url', 'url', 'url', false, 'https://example.com/v1') +
      '</div>'
    );
  }

  function open(title, content, values = {}, inPlace = false) {
    const slot = main.querySelector('.inline-slot');
    const inline = Boolean(slot && (authStep || inPlace));
    if (!modal.innerHTML) {
      if (current) detailTop = pane.scrollTop;
      else directoryTop = pane.scrollTop;
    }
    if (inline) {
      slot?.append(modal);
      main.classList.add('editing');
      for (const el of main.querySelectorAll('.bar,.models,.tabs')) el.setAttribute('inert', '');
    } else main.setAttribute('hidden', '');
    modal.removeAttribute('hidden');
    const back = inline ? '' : `<button type="button" class="crumb" data-action="overview" aria-label="${t('back')}" title="${t('back')}">${icon('back')}</button>`;
    modal.innerHTML = `<div class="${inline ? 'inline' : 'form-fields'}">${title ? `<h2>${back}${title}</h2>` : ''}${content}</div>`;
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
        if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = draft.values[i];
        else control.value = draft.values[i];
      });
    }
    saveState(dirty ? t('unsaved') : '');
    pane.scrollTop = draft?.top ?? 0;
    const first = modal.querySelector('input:not([type=hidden]),select');
    if (first instanceof HTMLElement && !draft) first.focus();
  }

  function draftControls() {
    return Array.from(modal.querySelectorAll('input:not([type=hidden]),select'))
      .filter((el) => el instanceof HTMLInputElement || el instanceof HTMLSelectElement);
  }
  function dialog(action, p, value) {
    if (['custom', 'editProvider', 'addModel', 'editModel', 'key'].includes(action)) {
      editing = { action, value, key: JSON.stringify([p?.id, p?.url, action, value]) };
    }
    const name = esc(p?.name ?? '');
    const credential = () => field('key', keyLabel(p), 'password') + p.fields.map((k) => field(k, k)).join('');
    switch (action) {
      case 'custom':
        return open(
          t('custom'),
          modelForm(
            'createProvider',
            providerFields() + field('key', 'key', 'password', true) + `<h3>${t('addModel')}</h3>`
          )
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
        return open(`${t(action)} · ${name}`, modelForm('addModels'));
      case 'editModel': {
        const model = p.models.find((m) => m.type === 'chat' && m.id === value);
        return open(
          `${t(action)} · ${name}`,
          form('updateModel', `<input type="hidden" name="originalId">` + modelFields(), 'save'),
          { originalId: model.id, modelId: model.id, ...model.settings }
        );
      }
      case 'dropModel':
        return open(
          t(action),
          form(
            'removeModel',
            `<p><code>${esc(value)}</code></p><input type="hidden" name="modelId" value="${esc(value)}">`,
            'confirm'
          )
        );
      case 'connect':
      case 'manageConnection': {
        const area = main.querySelector('#connection');
        if (area) {
          area.innerHTML = identity(p, action === 'manageConnection' && !area.querySelector('.manage-actions'));
          pane.scrollTop = 0;
        }
        break;
      }
      case 'key':
        return open(
          '',
          form('saveKey', credential() + `<p>${t('keyHint')} ${p.connection ? t('replace') : ''}</p>`, 'save'),
          {},
          true
        );
      case 'logout':
      case 'dropProvider':
        return open(
          t(action),
          form(action === 'logout' ? 'disconnect' : 'removeProvider', `<p>${t(action + 'Hint')}</p>`, 'confirm'),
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
    const cancel = footer();
    if (prompt?.kind === 'method') {
      const choices = prompt.methods
        .map((method) => `<button type="submit" value="${esc(method)}">${t(method)}</button>`)
        .join('');
      return open(
        t('chooseMethod'),
        `<form data-submit="answerAuthorization">${kind}<div class="methods">${choices}</div>${cancel}</form>`
      );
    }
    if (prompt?.kind === 'enterpriseDomain') {
      return open(
        t('oauth'),
        form(
          'answerAuthorization',
          kind +
            field('value', 'enterpriseDomain', 'text', true, esc(prompt.defaultDomain)) +
            `<p>${t('domainHint').replace('{domain}', esc(prompt.defaultDomain))}</p>`,
          'next'
        )
      );
    }
    const copy = prompt?.kind === 'copyCode';
    const message = code ? 'device' : copy ? 'copyHint' : 'wait';
    open(
      t('oauth'),
      `<div class="center"><p>${t(message)}</p>
      ${code ? `<code class="device">${esc(code)}</code>` : ''}
      ${url ? `<a class="auth-link" href="${esc(url)}" rel="noopener noreferrer" target="_blank">${t('open')}${icon('external')}</a>` : ''}</div>
      ${prompt ? form('answerAuthorization', kind + field('value', copy ? 'authorizationCode' : 'paste', 'password', false, copy ? '' : t('manual')), 'next') : cancel}`
    );
  }

  function close(keep = false) {
    if (editing) {
      if (keep && dirty) {
        drafts.set(editing.key, {
          top: pane.scrollTop,
          count: modal.querySelectorAll('fieldset').length,
          values: draftControls().map((el) => el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value),
        });
      } else drafts.delete(editing.key);
    }
    editing = undefined;
    dirty = false;
    saveState();
    authStep = undefined;
    if (modal.parentElement !== main.parentElement) main.after(modal);
    modal.setAttribute('hidden', '');
    modal.replaceChildren();
    main.removeAttribute('hidden');
    main.classList.remove('editing');
    for (const node of main.querySelectorAll('[inert]')) node.removeAttribute('inert');
    pane.scrollTop = current ? detailTop : directoryTop;
  }
  function error(code) {
    saveState(dirty ? t('unsaved') : '');
    const box = modal.innerHTML ? required(modal.querySelector('[role=alert]')) : notice;
    box.innerHTML = t(code) + (modal.innerHTML ? '' : button('reload', t('retry')));
    box.removeAttribute('hidden');
  }
  function busy(active) {
    saving = active;
    if (active) saveState(t('saving'));
    else if (dirty) saveState(t('unsaved'));
    for (const el of settings.querySelectorAll('button, .toggle, #provider-form input, #provider-form select')) {
      el.toggleAttribute('disabled', active);
    }
  }
  function saved(automatic = false) {
    saveState(t(automatic ? 'autoSaved' : 'saved'), true);
  }
  function leaveForm(keep) {
    close(keep);
    dispatch('cancel');
  }
  function back() {
    if (modal.innerHTML) leaveForm(true);
    else if (main.querySelector('.manage-actions')) dispatch('connect');
    else if (current) dispatch('overview');
    else if (settings.getAttribute('data-pick') === 'default') settings.dispatchEvent(new Event('return-to-default'));
    else return false;
    return true;
  }
  window.addEventListener('pagehide', () => dispatch('pagehide'));
  settings.addEventListener('close', () => {
    if (modal.innerHTML) leaveForm(true);
    if (current) dispatch('overview');
  });
  settings.addEventListener('leave-providers', () => {
    if (authStep) leaveForm(false);
    saveState();
  });
  settings.addEventListener('show-providers', () => {
    if (dirty) saveState(t('unsaved'));
  });
  settings.addEventListener('cancel', (e) => {
    if (saving || (!modal.closest('article[hidden]') && back())) e.preventDefault();
  });
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest('[data-action]');
    if (!(target instanceof HTMLButtonElement) || saving) return;
    const action = /** @type {ButtonAction} */ (target.dataset.action);
    if (action === 'overview') return back();
    if (action === 'provider') directoryTop = pane.scrollTop;
    if (action === 'group') pane.scrollTop = 0;
    if (action === 'language') {
      if (modal.innerHTML) {
        resume = editing;
        leaveForm(true);
      } else if (current) detailTop = pane.scrollTop;
      else directoryTop = pane.scrollTop;
    }
    if (action === 'cancel') return leaveForm(false);
    dispatch(action, target.dataset.value ?? '');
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
      await dispatch('toggleModel', { modelId: input.dataset.modelId, enabled: input.checked });
    } finally {
      input.ariaBusy = 'false';
    }
  });
  document.addEventListener('input', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.search === 'filter')
      dispatch('filter', event.target.value);
  });
  function markDirty() {
    if (!editing) return;
    dirty = true;
    saveState(t('unsaved'));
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
    if (list) fields.models = Array.from(list.querySelectorAll('fieldset'), (row) => readFields(row.elements));
    const intent = /** @type {SubmitIntent} */ (form.dataset.submit);
    const { submitter } = /** @type {SubmitEvent} */ (event);
    if (intent === 'answerAuthorization' && fields.kind === 'method' && submitter instanceof HTMLButtonElement) {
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
