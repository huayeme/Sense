import { translate } from '/i18n.js';

/** @import { AuthorizationStep, ButtonAction, Dispatch, SubmitIntent, FormFields, Field } from '../index.js' */

const paths = {
  search: '<circle cx="10.6" cy="10.6" r="7.1"/><path d="m16 16 5 5"/>',
  plus: '<path d="M12 4v16M4 12h16"/>', close: '<path d="M5 5l14 14M5 19 19 5"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>', back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  server: '<path d="M4 5h16v6H4zm0 8h16v6H4zm3-5h1m-1 8h1"/>',
  external: '<path d="M13 4h7v7m0-7L10 14m-1-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
};
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const icon = (id, title = '') => `<svg class="i ${id === 'arrow' ? 'arrow' : 'icon-' + id}" viewBox="0 0 24 24"><title>${title}</title>${paths[id]}</svg>`;
/** @param {ButtonAction} action */
const button = (action, content, cls = '', value = '') => `<button type="button" data-action="${action}" data-value="${esc(value)}" class="${cls}">${content}</button>`;
const brand = '<div class="brand"><img src="/icons/sense.svg" alt="">Sense</div>';
const count = n => `<span class="count">${n}</span>`;
const fmt = n => !n ? '—' : n % 1000000 === 0 ? `${n/1000000}M` : n % 1000 === 0 ? `${n/1000}K` : n.toLocaleString('en-US');

function logo(p) {
  let name = p.id.replace(/-cn$/, '');
  if (name.startsWith('qwen-')) name = 'qwen-token-plan';
  if (name.startsWith('xiaomi-')) name = 'xiaomi';
  if (name === 'opencode-go') name = 'opencode';
  if (name === 'zai-coding') name = 'zai';
  if (name === 'cloudflare-ai-gateway') name = 'cloudflare-workers-ai';
  if (p.custom || name === 'radius' || !/^[a-z0-9-]+$/.test(name)) return `<span class="logo">${icon('server')}</span>`;
  return `<span class="logo ${name}"><img src="/icons/${name}.svg" alt=""></span>`;
}

/** @template T @param {T | null} element @returns {T} */
function required(element) {
  if (!element) throw new Error('Missing view element');
  return element;
}

/** @param {HTMLElement} aside @param {HTMLElement} splitter */
function bindSidebarResize(aside, splitter) {
  const layout = aside.parentElement;
  if (!layout) return;
  const initial = aside.offsetWidth;
  const min = 240;
  let preferred = initial;
  let offset = 0;

  // A narrow window can temporarily constrain the user's chosen width.
  const apply = (width = preferred) => {
    const max = Math.min(360, layout.clientWidth - 744);
    const actual = Math.max(min, Math.min(max, Math.round(width)));
    aside.style.width = `${actual}px`;
    splitter.setAttribute('aria-valuemax', String(max));
    splitter.setAttribute('aria-valuenow', String(actual));
    return actual;
  };
  splitter.setAttribute('aria-valuemin', String(min));
  apply();
  window.addEventListener('resize', () => apply());
  splitter.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    offset = event.clientX - aside.offsetWidth;
    splitter.setPointerCapture(event.pointerId);
  });
  splitter.addEventListener('pointermove', event => {
    if (event.isPrimary && splitter.hasPointerCapture(event.pointerId)) {
      preferred = apply(event.clientX - offset);
    }
  });
  splitter.addEventListener('dblclick', () => {
    preferred = initial;
    apply();
  });
  splitter.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    preferred = apply(aside.offsetWidth + (event.key === 'ArrowLeft' ? -1 : 1));
  });
}

/** @param {Dispatch} dispatch @returns {ReturnType<typeof import('../index.js').createView>} */
export function createView(dispatch) {
  let language = navigator.language.startsWith('en') ? 'en' : 'zh-CN';
  const t = key => translate(language, key);
  const aside = required(document.querySelector('aside'));
  /** @type {HTMLElement} */
  const splitter = required(document.querySelector('.splitter'));
  bindSidebarResize(aside, splitter);
  const main = required(document.querySelector('main'));
  const modal = required(document.querySelector('dialog'));
  const notice = required(document.querySelector('[role=status]'));
  let authStep;
  const search = value => `<label class="search">${icon('search')}<input type="search" autocomplete="off" aria-label="${t('searchProviders')}" placeholder="${t('searchProviders')}" data-search="filter" value="${esc(value)}"></label>`;
  const media = input => input?.map(v => t(v === 'image' ? 'picture' : 'text')).join(' / ') ?? '—';
  const keyLabel = p => p.credentialType ?? 'key';
  const authNotice = p => p.notice ? `<p>${t(p.notice)}</p>` : '';
  const empty = () => `<div class="empty">${t('empty')}</div>`;

  function sidebar({ visible, current }) {
    const configured = visible.filter(p => p.connection || p.custom);
    const others = visible.filter(p => !p.connection && !p.custom);
    const group = (name, items) => items.length ? `<div class="group">${t(name)}</div>` + items.map(p =>
      button('provider', `${logo(p)}<span class="text">${esc(p.name)}</span>${p.connection ? '<span class="live"></span>' : ''}`,
        `provider${p.id === current.id ? ' selected' : ''}`, p.id)).join('') : '';
    return group('configured', configured) + group(configured.length ? 'others' : 'all', others) || empty();
  }

  function rows({ models, group }) {
    if (!models.length) return empty();
    const chat = group === 'chat', image = group === 'image';
    const head = chat ? ['modelName', 'context', 'maxOutput', 'input', 'thinking']
      : image ? ['modelName', 'input', 'output'] : ['modelName', 'context', 'input'];
    const grid = `grid ${group}`;
    return `<div class="${grid} head">${[...head, 'enabled'].map(k => `<span>${t(k)}</span>`).join('')}</div>` + models.map(m => {
      const levels = m.thinking.some(level => level !== 'off')
        ? m.thinking.map(level => `<span>${t(level)}</span>`).join(' ') : '—';
      const actions = m.manual && chat ? `<div class="model-actions">${button('editModel', t('editModel'), '', m.id)}${button('dropModel', t('dropModel'), 'danger', m.id)}</div>` : '';
      return `<div class="${grid} model">
        <div class="model-name"><strong>${esc(m.name)}</strong>${m.id !== m.name ? `<code>${esc(m.id)}</code>` : ''}${actions}</div>
        ${image ? '' : `<span>${fmt(m.context)}</span>`}
        ${chat ? `<span>${fmt(m.maxOutput)}</span>` : ''}
        <span>${media(m.input)}</span>
        ${image ? `<span>${media(m.output)}</span>` : ''}
        ${chat ? `<span class="levels">${levels}</span>` : ''}
        <input class="model-switch" type="checkbox" role="switch" aria-label="${t('enabled')} ${esc(m.id)}"
          data-model-id="${esc(m.id)}" ${m.enabled ? 'checked' : ''}>
      </div>`;
    }).join('');
  }

  function catalog(state) {
    const { groups, group } = state;
    const tabs = groups.map(g => button('group', t(g.type) + count(g.count), g.type === group ? 'active' : '', g.type)).join('');
    return `<div class="tools"><h2>${tabs}</h2>
      ${group === 'chat' && state.current?.canAddModel ? button('addModel', icon('plus') + t('addModel'), 'dark') : ''}</div>
      <div class="table">${rows(state)}</div>`;
  }

  function identity(p) {
    const status = p.connection === 'oauth' ? 'authorized' : p.connection === 'local' ? 'local' : 'saved';
    const badge = p.connection ? `<span class="state">${t(status)}</span>` : '';
    const description = p.connection ? t(p.connection === 'key' ? keyLabel(p) : p.connection)
      : [p.oauth && t('oauth'), p.key && t(keyLabel(p))].filter(Boolean).join(' / ');
    return `<div class="identity">${logo(p)}<div><h1>${esc(p.name)}${badge}</h1>${p.connection === 'local' ? '' : `<p>${description}</p>`}</div>
      ${p.connection || p.custom ? button('manageConnection', t('manage') + icon('down')) : button('connect', t('connect'), 'dark')}</div>`;
  }

  function overview(providers) {
    const saved = providers.filter(p => p.connection || p.custom);
    return `<h1>${t('title')}</h1><div class="tools"><h2>${t('configured')}${count(saved.length)}</h2>
      ${button('manage', t('manageProviders') + icon('arrow'), 'dark')}</div><div class="table shortlist">` +
      (saved.length ? saved.map(p => button('provider', `${logo(p)}<div><strong>${esc(p.name)}</strong><small>${t(p.connection === 'key' ? keyLabel(p) : p.connection || 'custom')}</small></div>${icon('arrow')}`, '', p.id)).join('') : `<p class="empty">${t('first')}</p>`) + '</div>';
  }

  function render(state, part) {
    if (part === 'catalog') { required(main.querySelector('.catalog')).innerHTML = catalog(state); return; }
    document.documentElement.lang = language;
    document.title = `${t('title')} · Sense`;
    splitter.setAttribute('aria-label', t('resizeSidebar'));
    splitter.title = t('resizeSidebar');
    notice.setAttribute('hidden', '');
    const p = state.current;
    const browsing = p || state.filter;
    if (part === 'filter') {
      // Preserve the search input, caret and IME composition while updating both panels.
      required(aside.querySelector('.providers')).innerHTML = sidebar(state);
    } else {
      const previous = aside.querySelector('.providers')?.scrollTop ?? 0;
      aside.innerHTML = brand + (browsing ? `${search(state.filter)}<div class="providers">${sidebar(state)}</div>
        <div class="pinned">${button('custom', icon('plus') + t('custom'))}</div>` :
        `<div class="folder"><div class="group">${t('settings')}</div>${button('manage', t('title') + icon('arrow'), 'provider selected')}</div>`);
      if (browsing) required(aside.querySelector('.providers')).scrollTop = previous;
    }
    aside.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
    const content = p ? identity(p) + `<div class="catalog">${catalog(state)}</div>` : browsing ? empty() : overview(state.providers);
    main.innerHTML = `<div class="crumb">${browsing ? button('overview', icon('back') + t('settings'), 'return') + icon('arrow') + `<span>${t('title')}</span>` : t('settings')}
      ${button('language', language === 'en' ? '中文' : 'English', 'language')}</div>
      <div class="scroll"><div class="wrap">${content}</div></div>`;
  }

  const field = (name, label, type = 'text', optional = false, placeholder = '') =>
    `<label class="field">${t(label)}${optional ? `<small>${t('optional')}</small>` : ''}<input name="${name}" type="${type}" placeholder="${placeholder}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" ${type === 'number' ? 'min="1" step="1"' : ''} ${optional ? '' : 'required'}></label>`;
  const footer = (label, extra = '') => `<footer>${extra}${button('cancel', t('cancel'))}<button type="submit" class="dark">${t(label)}</button></footer>`;
  /** @param {SubmitIntent} intent */
  const form = (intent, content, label, extra = '') => `<form data-submit="${intent}" autocomplete="off">${content}${footer(label, extra)}</form>`;

  function modelFields(batch = false) {
    return `<fieldset class="model-fields">
      <div class="pair">${field('modelId', 'modelId')}${field('displayName', 'displayName', 'text', true)}</div>
      <div class="pair">${field('contextWindow', 'context', 'number', true, '128000')}${field('maxTokens', 'maxOutput', 'number', true, '16384')}</div>
      <div class="options"><label class="option"><input name="images" type="checkbox">${t('vision')}</label>
      <label class="option"><input name="reasoning" type="checkbox">${t('reasoning')}</label>
      ${batch ? `<button type="button" data-row="remove">${t('removeRow')}</button>` : ''}</div></fieldset>`;
  }

  /** @param {'createProvider' | 'addModels'} intent */
  function modelForm(intent, heading = '') {
    const list = `<div class="model-list">${modelFields(true)}</div>`;
    const more = `<button type="button" data-row="add">${icon('plus')}${t('anotherModel')}</button>`;
    return form(intent, heading + list, 'add', more);
  }

  function providerFields() {
    return `<div class="pair">${field('name', 'name')}
      <sense-dropdown class="field"><label for="provider-protocol">${t('protocol')}</label>
        <select id="provider-protocol" name="protocol">
          <option value="chat">OpenAI Chat Completions</option><option value="responses">OpenAI Responses</option>
          <option value="messages">Anthropic Messages</option><option value="gemini">Google Generative AI</option>
        </select>
      </sense-dropdown></div>` +
      field('url', 'url', 'url', false, 'https://example.com/v1');
  }

  function open(title, content, values = {}) {
    modal.innerHTML = `<header><h2 id="dialog-title">${title}</h2>${button('cancel', icon('close', t('close')), 'plain')}</header>
      ${content}<div role="alert" hidden></div>`;
    for (const [key, value] of Object.entries(values)) {
      const el = required(modal.querySelector('form')).elements.namedItem(key);
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = value;
      else if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = value ?? '';
    }
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    const first = modal.querySelector('input:not([type=hidden]),select');
    if (first instanceof HTMLElement) first.focus();
  }

  function dialog(action, p, value) {
    const name = esc(p?.name ?? '');
    const credential = () => field('key', keyLabel(p), 'password') + p.fields.map(k => field(k, k)).join('');
    switch (action) {
      case 'custom':
        return open(t('custom'), modelForm('createProvider', providerFields() + field('key', 'key', 'password', true) +
          `<h3>${t('addModel')}</h3>`));
      case 'editProvider':
        return open(t(action), form('updateProvider', providerFields() +
          (p.connection === 'key' ? `<p>${t('changeUrlHint')}</p>` : ''), 'save'),
        { name: p.name, url: p.url, protocol: p.protocol });
      case 'addModel':
        return open(`${t(action)} · ${name}`, modelForm('addModels'));
      case 'editModel': {
        const model = p.models.find(m => m.type === 'chat' && m.id === value);
        return open(`${t(action)} · ${name}`, form('updateModel', `<input type="hidden" name="originalId">` + modelFields(), 'save'),
          { originalId: model.id, modelId: model.id, ...model.settings });
      }
      case 'dropModel':
        return open(t(action), form('removeModel', `<p><code>${esc(value)}</code></p><input type="hidden" name="modelId" value="${esc(value)}">`, 'confirm'));
      case 'connect':
        return open(`${t('connect')} · ${name}`, `<div class="signin">${p.oauth ? button('oauth', t('signIn') + icon('external'), 'primary dark') : ''}
          ${authNotice(p)}
          ${p.oauth && p.key ? `<div class="or">${t('or')}</div>` : ''}
          ${p.key ? form('saveKey', credential() + `<p>${t('keyHint')}</p>`, 'save') : ''}</div>`);
      case 'manageConnection':
        return open(`${t('manage')} · ${name}`, (p.custom ? `<div class="choice provider-config"><span>${esc(p.url)}</span>${button('editProvider', t('editProvider'))}</div>` : '') +
          (p.oauth ? `${authNotice(p)}<div class="choice">${t('oauth')}${button('oauth', t(p.connection === 'oauth' ? 'again' : 'signIn'))}</div>` : '') +
          (p.key ? `<div class="choice">${t(keyLabel(p))}${button('key', t(p.connection === 'key' ? 'replaceCredential' : 'useCredential'))}</div>` : '') +
          `<footer>${p.custom ? button('dropProvider', t('dropProvider'), 'danger') : ''}${p.connection && p.connection !== 'local' ? button('logout', t('logout'), 'danger') : ''}</footer>`);
      case 'key': return open(name, form('saveKey', credential() + `<p>${t('keyHint')} ${p.connection ? t('replace') : ''}</p>`, 'save'));
      case 'logout': case 'dropProvider':
        return open(`${t(action)} · ${name}`, form(action === 'logout' ? 'disconnect' : 'removeProvider', `<p>${t(action + 'Hint')}</p>`, 'confirm'));
    }
  }

  /** @param {AuthorizationStep} step */
  function authorize({ url, code, prompt }) {
    const signature = JSON.stringify([url, code, prompt]);
    if (authStep === signature) return;
    authStep = signature;
    const kind = prompt ? `<input type="hidden" name="kind" value="${esc(prompt.kind)}">` : '';
    const cancel = `<footer>${button('cancel', t('cancel'))}</footer>`;
    if (prompt?.kind === 'method') {
      const choices = prompt.methods.map(method =>
        `<button type="submit" value="${esc(method)}">${t(method)}</button>`).join('');
      return open(t('chooseMethod'), `<form data-submit="answerAuthorization">${kind}<div class="methods">${choices}</div>${cancel}</form>`);
    }
    if (prompt?.kind === 'enterpriseDomain') {
      return open(t('oauth'), form('answerAuthorization', kind +
        field('value', 'enterpriseDomain', 'text', true, esc(prompt.defaultDomain)) +
        `<p>${t('domainHint').replace('{domain}', esc(prompt.defaultDomain))}</p>`, 'next'));
    }
    const copy = prompt?.kind === 'copyCode';
    const message = code ? 'device' : copy ? 'copyHint' : 'wait';
    open(t('oauth'), `<div class="center"><p>${t(message)}</p>
      ${code ? `<code class="device">${esc(code)}</code>` : ''}
      ${url ? `<a class="auth-link" href="${esc(url)}" rel="noopener noreferrer" target="_blank">${t('open')}${icon('external')}</a>` : ''}</div>
      ${prompt ? form('answerAuthorization', kind + field('value', copy ? 'authorizationCode' : 'paste', 'password', false, copy ? '' : t('manual')), 'next') : cancel}`);
  }

  function close() {
    authStep = undefined;
    modal.close();
    modal.replaceChildren();
  }
  function error(code) {
    const box = modal.open ? required(modal.querySelector('[role=alert]')) : notice;
    box.innerHTML = t(code) + (modal.open ? '' : button('reload', t('retry')));
    box.removeAttribute('hidden');
  }
  function busy(active) {
    for (const el of modal.querySelectorAll('button')) el.disabled = active;
  }
  window.addEventListener('pagehide', () => dispatch('pagehide'));
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest('[data-action]');
    if (!(target instanceof HTMLButtonElement)) return;
    const action = /** @type {ButtonAction} */ (target.dataset.action);
    if (action === 'cancel') close();
    dispatch(action, target.dataset.value ?? '');
  });
  main.addEventListener('change', async event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.dataset.modelId) return;
    notice.setAttribute('hidden', '');
    if (input.ariaBusy === 'true') {
      input.checked = !input.checked;
      return;
    }
    input.ariaBusy = 'true';
    try { await dispatch('toggleModel', { modelId: input.dataset.modelId, enabled: input.checked }); }
    finally { input.ariaBusy = 'false'; }
  });
  document.addEventListener('input', event => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.search === 'filter') dispatch('filter', event.target.value);
  });
  modal.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest('[data-row]');
    if (!(control instanceof HTMLButtonElement)) return;
    const list = required(modal.querySelector('.model-list'));
    if (control.dataset.row === 'add') {
      list.insertAdjacentHTML('beforeend', modelFields(true));
      list.lastElementChild?.querySelector('input')?.focus({ preventScroll: true });
      modal.scrollTop = modal.scrollHeight;
    } else if (list.childElementCount > 1) {
      const row = required(control.closest('fieldset'));
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      next?.querySelector('input')?.focus();
    }
  });
  modal.addEventListener('cancel', event => {
    event.preventDefault();
    if (modal.querySelector('button:disabled')) return;
    close();
    dispatch('cancel');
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
  modal.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const list = form.querySelector('.model-list');
    /** @type {FormFields} */
    const fields = readFields([...form.elements].filter(el => !list?.contains(el)));
    if (list) fields.models = Array.from(list.querySelectorAll('fieldset'), row => readFields(row.elements));
    const intent = /** @type {SubmitIntent} */ (form.dataset.submit);
    if (intent === 'answerAuthorization' && fields.kind === 'method' && event.submitter instanceof HTMLButtonElement) {
      fields.value = event.submitter.value;
    }
    dispatch('submit', { intent, fields });
  });
  return { render, dialog, authorize, close, error, busy,
    language() { language = language === 'en' ? 'zh-CN' : 'en'; },
    loading() { main.textContent = t('loading'); },
  };
}
