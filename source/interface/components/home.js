import { $, esc, icon, saveState } from './common.js';
import { logo } from './providers.js';
import { activityPanel, toggleActivity } from './activities.js';
import { setupMarkdown, renderMarkdown, enhanceMarkdown, markdownAction, copyFeedback } from './markdown.js';
import { translate } from '/i18n.js';

/** @import { Dispatch, ViewState } from '../index.js' */

// Keep model identity independent of its display name and provider ordering.
/** @param {ViewState['providers']} providers */
export function enabledModels(providers) {
  return providers.flatMap((provider) =>
    provider.models
      .filter((m) => provider.connection && m.enabled && m.type === 'chat')
      .map((m) => ({
        key: JSON.stringify([provider.id, m.id]),
        provider,
        name: m.name,
        id: m.id,
        levels: m.thinking,
      }))
  );
}

export function messageBody({ text, activity = /** @type {unknown[]} */ ([]), role }, index, preferences) {
  const user = role === 'user';
  const body = user ? esc(text) : renderMarkdown(text, index);
  return `<div class="msg${user ? ' user' : ''}" data-line="${index}">${activityPanel(activity || [], preferences)}<div class="text${user ? '' : ' markdown'}">${body}</div><div class="actions"><button class="icon" data-act="copy" title="复制">${icon('copy')}</button><button class="icon" data-act="quote" title="引用">${icon('quote')}</button>${user ? `<button class="icon" data-act="edit" title="编辑">${icon('edit')}</button>` : ''}</div></div>`;
}

/** @param {Dispatch} dispatch */
export function mountHome(dispatch) {
  const app = $('#app'),
    box = $('#prompt'),
    stream = $('#stream'),
    menu = $('#menu'),
    modal = $('#global'),
    settings = $('#settings'),
    mobile = matchMedia('(max-width:760px)');
  const primary = $('#general'),
    providerPage = $('#provider-page');
  const tabs = ['conversation', 'title', 'workspace'];
  const sectionIcons = ['chat', 'layers', 'folder'];
  let language = 'zh-CN',
    page = 0,
    workspacePath = '';
  const t = (key) => translate(language, key);
  const modes = ['expanded', 'collapsed', 'hidden'];
  const enter = ['sendMessage', 'lineBreak'];
  const prefs = {
    model: '',
    level: 'medium',
    thinking: 'collapsed',
    tools: 'expanded',
    pc: enter[0],
    touch: enter[1],
  };
  const options = ['model', 'level', 'thinking', 'tools', 'pc', 'touch'];
  // Only appearance and default selections are stored, never drafts or account data.
  try {
    const stored = JSON.parse(localStorage.getItem('sense.preferences') || '{}');
    for (const key of options) if (typeof stored[key] === 'string') prefs[key] = stored[key];
  } catch {}
  /** @type {ReturnType<typeof enabledModels>} */
  let models = [];
  function newDraft() {
    return {
      text: '',
      files: /** @type {File[]} */ ([]),
      model: prefs.model,
      level: prefs.level,
      preview: false,
      fav: false,
      start: 0,
      end: 0,
      lines: /** @type {Array<{text:string;role:string;activity?:unknown[]}>} */ ([]),
    };
  }
  /** @type {ReturnType<typeof newDraft>[]} */
  const drafts = [];
  let active = newDraft();
  const caption = (d) => d.text.trim().split('\n')[0].slice(0, 60) || d.files[0]?.name || t('newChat');
  document
    .querySelectorAll('[data-icon]')
    .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.getAttribute('data-icon'))));
  setupMarkdown();
  function hideMenu() {
    menu.hidden = true;
    document.querySelector('.entry.open')?.classList.remove('open');
  }
  function place(el) {
    menu.hidden = false;
    const r = el.getBoundingClientRect(),
      b = menu.getBoundingClientRect();
    menu.style.left = Math.max(9, Math.min(innerWidth - b.width - 9, r.left)) + 'px';
    menu.style.top =
      Math.max(
        8,
        Math.min(
          innerHeight - b.height - 8,
          r.bottom + 8 + b.height < innerHeight ? r.bottom + 6 : r.top - b.height - 8
        )
      ) + 'px';
  }
  function collapse(on) {
    app.classList.toggle('closed', on);
    hideMenu();
  }
  $('#collapse').onclick = $('#veil').onclick = () => collapse(true);
  $('#expand').onclick = () => collapse(false);
  collapse(mobile.matches);
  mobile.onchange = (e) => collapse(e.matches);
  const split = $('#split');
  split.onpointerdown = (e) => {
    if (e.button === 0) split.setPointerCapture(e.pointerId);
  };
  split.ondblclick = () => app.style.removeProperty('--side');
  split.onpointermove = (e) => {
    if (split.hasPointerCapture(e.pointerId))
      app.style.setProperty('--side', Math.max(218, Math.min(e.clientX, 360)) + 'px');
  };
  document.addEventListener('pointerdown', (e) => {
    if (!menu.contains(e.target)) hideMenu();
  });
  window.addEventListener('resize', hideMenu);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || modal.open || settings.open || $('#image-view').open) return;
    if (!menu.hidden) hideMenu();
    else if (mobile.matches) collapse(true);
  });
  function sidebar() {
    $('#chats').innerHTML = [true, false]
      .map((fav) => {
        const items = drafts
          .map((d, i) =>
            d.fav === fav
              ? `<div class="entry row ${d === active ? 'active' : ''}" data-id="${i}"><button><span class="clip">${esc(caption(d))}</span></button><button class="icon" title="${t('actions')}">${icon('more')}</button></div>`
              : ''
          )
          .join('');
        return items ? `<div class="group">${t(fav ? 'favorites' : 'drafts')}</div>` + items : '';
      })
      .join('');
  }
  $('#chats').onclick = (e) => {
    const el = e.target.closest('[data-id]');
    if (!el) return;
    const draft = drafts[el.dataset.id];
    if (!e.target.closest('.icon')) return openDraft(draft);
    el.classList.add('open');
    menu.className = '';
    menu.innerHTML = `<button>${icon('star')}${t(draft.fav ? 'unstar' : 'star')}</button>`;
    menu.onclick = () => {
      draft.fav = !draft.fav;
      hideMenu();
      sidebar();
    };
    place(el.querySelector('.icon'));
  };
  function greeting() {
    const h = new Date().getHours();
    return language === 'en'
      ? 'What’s on your mind?'
      : `${h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'}，今天想聊点什么？`;
  }
  function remember() {
    active.start = box.selectionStart;
    active.end = box.selectionEnd;
    if (active.text.trim() || active.files.length || active.lines.length) {
      if (!drafts.includes(active)) drafts.unshift(active);
    } else if (drafts.includes(active)) drafts.splice(drafts.indexOf(active), 1);
  }
  function openDraft(draft) {
    hideMenu();
    if (mobile.matches) collapse(true);
    remember();
    active = draft;
    box.value = draft.text;
    box.setSelectionRange(draft.start, draft.end);
    sidebar();
    attachments();
    renderModel();
    refresh();
    syncInput();
  }
  $('#new').onclick = () => {
    openDraft(newDraft());
    box.focus();
  };
  let previewTimer;
  function refresh() {
    clearTimeout(previewTimer);
    const preview = active.preview && active.text.trim();
    app.classList.toggle('blank', !preview && !active.lines.length);
    $('#title').textContent = preview ? t('mdPreview') : active.lines.length ? caption(active) : t('newChat');
    $('#preview').setAttribute('aria-pressed', String(Boolean(preview)));
    const lines = active.lines.map((line, i) => messageBody(line, i, prefs));
    if (preview)
      lines.push(
        `<div class="msg"><div class="text markdown">${renderMarkdown(active.text, lines.length)}</div></div>`
      );
    stream.innerHTML = lines.join('');
    enhanceMarkdown(stream);
  }
  function syncInput() {
    box.style.height = 'auto';
    box.style.height = box.scrollHeight + 'px';
    $('#preview').hidden = !active.text.trim();
  }
  box.oninput = () => {
    active.text = box.value;
    if (!active.text.trim() && active.preview) {
      active.preview = false;
      refresh();
    }
    remember();
    sidebar();
    syncInput();
    if (active.preview) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(refresh, 140);
    }
  };
  const send = $('#send'), toast = $('#toast');
  const touch = matchMedia('(pointer: coarse)');
  let toastTimer, nativeEnter = false;
  function handleEnter(event) {
    if (event.isComposing || !event.cancelable) return;
    const mode = navigator.maxTouchPoints > 0 && touch.matches ? prefs.touch : prefs.pc;
    if (mode !== 'sendMessage' && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (!send.disabled) return send.click();
    // Sending is not connected yet. Preserve the draft and explain why Enter did not send it.
    toast.textContent = send.title;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2200);
  }
  box.onkeydown = (event) => {
    if (event.key !== 'Enter') return;
    nativeEnter = event.shiftKey || event.isComposing || event.keyCode === 229;
    if (!nativeEnter) handleEnter(event);
  };
  // Some software keyboards emit only beforeinput. Leave Shift+Enter and IME confirmation native.
  box.onbeforeinput = (event) => {
    if (event.inputType !== 'insertLineBreak' && event.inputType !== 'insertParagraph') return;
    if (!nativeEnter) handleEnter(event);
    nativeEnter = false;
  };
  box.onkeyup = box.onblur = () => { nativeEnter = false; };
  $('#preview').onclick = () => {
    active.preview = !active.preview;
    refresh();
    syncInput();
  };
  function attachments() {
    $('#attachments').innerHTML = active.files
      .map(
        (f, i) =>
          `<button data-file="${i}" title="${t('removeFile')}">${icon('file')}<span class="clip">${esc(f.name)}</span>${icon('x')}</button>`
      )
      .join('');
  }
  $('#add').onclick = () => $('#files').click();
  $('#files').onchange = (e) => {
    active.files.push(...e.target.files);
    e.target.value = '';
    attachments();
    remember();
    sidebar();
  };
  $('#attachments').onclick = (e) => {
    const el = e.target.closest('[data-file]');
    if (el) {
      active.files.splice(Number(el.dataset.file), 1);
      attachments();
      remember();
      sidebar();
    }
  };
  stream.addEventListener('click', toggleActivity);
  stream.onclick = (e) => {
    if (markdownAction(e)) return;
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const msg = btn.closest('[data-line]');
    if (!msg) return;
    const text = active.lines[+msg.dataset.line].text;
    if (btn.dataset.act === 'copy') return copyFeedback(btn, text, msg.querySelector('.text'));
    box.value = btn.dataset.act === 'edit' ? text : `> ${text.replaceAll('\n', '\n> ')}\n\n` + box.value;
    box.dispatchEvent(new Event('input'));
    box.focus();
  };
  const findModel = (key) => models.find((m) => m.key === key);
  function levelFor(key, level) {
    const supported = findModel(key)?.levels || [];
    return supported.includes(level) ? level : supported.includes('medium') ? 'medium' : supported[0] || 'off';
  }
  function renderModel() {
    const item = findModel(active.model);
    const effective = levelFor(active.model, active.level);
    $('#model').innerHTML =
      (item ? logo(item.provider) : '') +
      `<span class="clip">${esc(item?.name || t('chooseModel'))}</span>` +
      icon('down');
    $('#level').innerHTML = icon('light') + `<span class="clip">${t(effective)}</span>` + icon('down');
    $('#level').hidden = !item || !item.levels.some((x) => x !== 'off');
    $('#level').disabled = !item || item.levels.length < 2;
    $('#level').title = t('level') + '：' + t(effective);
  }
  function choose(isModel) {
    const btn = $(isModel ? '#model' : '#level');
    if (isModel && !models.length) return openSettings(1, '', 'current');
    menu.className = isModel ? 'models' : '';
    menu.innerHTML =
      (isModel
        ? `<div class="row">${icon('search')}<input placeholder="${t('searchModels')}" aria-label="${t('searchModels')}"></div>`
        : '') + '<div class="list"></div>';
    const list = menu.lastChild;
    function fill(q = '') {
      const entries = isModel
        ? models
        : (findModel(active.model)?.levels || []).map((key) => ({ key, name: t(key), id: '', provider: null }));
      let last = '';
      list.innerHTML =
        entries
          .map(({ provider, key, name, id }) => {
            if (!`${provider?.name || ''} ${name} ${id}`.toLowerCase().includes(q.toLowerCase())) return '';
            const header =
              provider && provider.id !== last ? `<div class="group">${esc(provider.name)}</div>` : '';
            if (provider) last = provider.id;
            return (
              header +
              `<button data-item="${esc(key)}">${provider ? logo(provider) : ''}<span class="clip">${esc(name)}</span>${key === (isModel ? active.model : levelFor(active.model, active.level)) ? '<span class="check">' + icon('check') + '</span>' : ''}</button>`
            );
          })
          .join('') || `<p class="empty">${t('empty')}</p>`;
    }
    fill();
    menu.onclick = (e) => {
      const v = e.target.closest('[data-item]')?.dataset.item;
      if (!v) return;
      if (isModel) active.model = v;
      else active.level = v;
      renderModel();
      hideMenu();
    };
    place(btn);
    if (isModel) {
      const input = menu.querySelector('input');
      input.oninput = () => fill(input.value);
      input.focus();
    }
  }
  $('#model').onclick = () => choose(true);
  $('#level').onclick = () => choose(false);
  function row(key) {
    const label = t(key === 'thinking' ? 'thinkingDisplay' : key);
    if (key === 'model' || key === 'level') {
      const choice = findModel(prefs.model);
      const values =
        key === 'model'
          ? models.map((m) => [
              m.key,
              models.some((other) => other !== m && other.name === m.name)
                ? `${m.name} · ${m.provider.name}`
                : m.name,
            ])
          : (choice?.levels || []).map((v) => [v, t(v)]);
      const value = key === 'model' ? choice?.key : levelFor(prefs.model, prefs.level);
      const control =
        key === 'model' && !models.length
          ? `<button class="btn" data-open-models>${t('manageProviders')}</button>`
          : `<sense-dropdown><select hidden id="preference-${key}" aria-label="${label}" data-pref="${key}" ${!values.length ? 'disabled' : ''}>${!values.length ? `<option>${t('off')}</option>` : !value ? `<option disabled selected>${t('chooseModel')}</option>` : ''}${values.map(([v, name]) => `<option value="${esc(v)}" ${value === v ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></sense-dropdown>`;
      return `<div class="setting" id="opt-${key}"><span class="grow">${label}</span><div class="select">${control}</div></div>`;
    }
    const choices = (key === 'pc' || key === 'touch' ? enter : modes)
      .map(
        (v) =>
          `<label><input type="radio" name="${key}" data-pref="${key}" value="${v}" ${prefs[key] === v ? 'checked' : ''}><span>${t(v)}</span></label>`
      )
      .join('');
    return `<div class="setting row" id="opt-${key}"><span class="grow">${label}</span><div class="segment" role="radiogroup" aria-label="${label}">${choices}</div></div>`;
  }
  function general() {
    if (page === 1) return;
    primary.innerHTML =
      page === 2
        ? `<h2>${t('defaultWorkspace')}</h2><p class="help">${t('workspaceNote')}</p><div class="path">${icon('folder')}<code>${esc(workspacePath || t('loading'))}</code></div>`
        : `<h2>${t('newChat')}</h2>${row('model')}${row('level')}<h2>${t('process')}</h2>${row('thinking')}${row('tools')}<h2>${t('returnKey')}</h2>${row('pc')}${row('touch')}`;
  }
  const positions = [0, 0, 0];
  function openSettings(index = 0, focus = '', pick = '') {
    hideMenu();
    if (settings.open) positions[page] = $('#prefs').scrollTop;
    else {
      positions.fill(0);
      saveState();
    }
    if (pick) settings.dataset.pick = pick;
    else if (index !== 1 || !settings.open) delete settings.dataset.pick;
    if (page === 1 && index !== 1) settings.dispatchEvent(new Event('leave-providers'));
    page = index;
    settings.classList.remove('menu');
    $('#settings-section').hidden = page === 1;
    $('#provider-heading').hidden = page !== 1;
    $('#settings-section').textContent = t(tabs[page]);
    $('#settings nav').innerHTML = tabs
      .map(
        (key, i) =>
          `<button data-tab="${i}" class="nav${page === i ? ' active' : ''}" ${page === i ? 'aria-current="page"' : ''}>${icon(sectionIcons[i])}${t(key)}</button>`
      )
      .join('');
    primary.hidden = page === 1;
    providerPage.hidden = page !== 1;
    general();
    if (!settings.open) {
      settings.showModal();
      trackSettings();
    }
    $('#prefs').scrollTop = positions[page];
    if (page === 1) settings.dispatchEvent(new Event('show-providers'));
    if (page === 2 && !workspacePath) dispatch('workspace');
    if (focus) {
      const el = document.getElementById('opt-' + focus);
      el?.scrollIntoView({ block: 'center' });
      el?.animate([{ background: '#f8f0d7' }, { background: 'transparent' }], 1000);
    }
  }
  $('#settings nav').onclick = (e) => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    settings.classList.remove('menu');
    if (Number(tab.dataset.tab) !== page) openSettings(+tab.dataset.tab);
  };
  settings.addEventListener('return-to-default', () => openSettings(0, 'model'));
  $('#prefsBtn').onclick = () => openSettings();
  $('#rail-close').onclick = $('#close').onclick = () => settings.close();
  primary.onclick = (e) => {
    if (e.target.closest('[data-open-models]')) openSettings(1, '', 'default');
  };
  function savePreference(key, value) {
    const next = { ...prefs, [key]: value };
    if (key === 'model') next.level = levelFor(next.model, next.level);
    try {
      localStorage.setItem('sense.preferences', JSON.stringify(next));
    } catch {
      general();
      saveState(t('saveFailed'));
      return false;
    }
    Object.assign(prefs, next);
    saveState();
    if (key === 'model') general();
    if (!active.lines.length && !active.text && !active.files.length && (key === 'model' || key === 'level')) {
      active.model = prefs.model;
      active.level = prefs.level;
      renderModel();
    }
    return true;
  }
  primary.onchange = (e) => {
    const key = e.target.dataset.pref;
    if (!options.includes(key) || !savePreference(key, e.target.value)) return;
    if (active.lines.length && (key === 'tools' || key === 'thinking')) {
      for (const msg of stream.querySelectorAll('[data-line]')) {
        msg.querySelector('.activity')?.remove();
        msg.insertAdjacentHTML('afterbegin', activityPanel(active.lines[+msg.dataset.line].activity || [], prefs));
      }
    }
  };
  /** @type {Array<()=>void>} */ let choices = [];
  function results() {
    const q = $('#query').value.trim().toLowerCase();
    choices = [];
    function hit(name, sub, symbol, run) {
      const i = choices.push(run) - 1;
      return `<button data-hit="${i}">${icon(symbol)}<span class="grow clip">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
    }
    function group(label, items) {
      return items.length ? `<div class="group">${t(label)}</div>${items.join('')}` : '';
    }
    const has = (s) => s.toLowerCase().includes(q);
    const items = drafts
      .filter((d) => has(d.text) || has(caption(d)))
      .map((d) => hit(caption(d), '', 'chat', () => openDraft(d)));
    const links = tabs.flatMap((key, i) =>
      has(t(key)) ? [hit(t(key), t('settings'), sectionIcons[i], () => openSettings(i))] : []
    );
    if (q)
      for (const key of options) {
        const label = t(key === 'thinking' ? 'thinkingDisplay' : key);
        if (has(label) || (['pc', 'touch'].includes(key) && has(t('returnKey') + ' ' + t('input'))))
          links.push(hit(label, t('conversation'), 'settings', () => openSettings(0, key)));
      }
    $('#results').innerHTML =
      group('drafts', items) + group('settings', links) || `<div class="empty">${t('empty')}</div>`;
  }
  $('#search').onclick = () => {
    remember();
    sidebar();
    $('#query').value = '';
    results();
    modal.showModal();
    $('#query').focus();
  };
  $('#cancel').onclick = () => modal.close();
  $('#query').oninput = results;
  $('#results').onclick = (e) => {
    const btn = e.target.closest('[data-hit]');
    if (btn) {
      modal.close();
      choices[+btn.dataset.hit]();
    }
  };
  modal.onclick = (e) => {
    if (e.target !== modal) return;
    const r = modal.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
  };
  function labels() {
    document.documentElement.lang = language;
    split.title = t('resizeSidebar');
    $('#new').innerHTML = icon('plus') + t('newChat');
    $('#prefsBtn').innerHTML = icon('settings') + t('settings');
    $('#title').textContent = active.preview
      ? t('mdPreview')
      : active.lines.length
        ? caption(active)
        : t('newChat');
    $('#greeting').textContent = greeting();
    $('#settings-title').textContent = t('settings');
    $('#language').innerHTML = icon('globe') + (language === 'en' ? 'English' : '简体中文') + icon('down');
    $('#rail-close').title = $('#close').title = t('close');
    $('#settings-back').innerHTML = icon('back');
    $('#settings-back').title = t('back');
    $('#query').placeholder = t('searchAll');
    box.placeholder = t('writeMessage');
    send.title = t('noChat');
    $('#preview').title = t('mdPreview');
    sidebar();
    renderModel();
  }
  labels();
  syncInput();
  // Keep one guard entry for the dialog, never form content or credentials.
  function trackSettings() {
    if (!history.state?.senseSettings) history.pushState({ senseSettings: true }, '');
  }
  window.addEventListener('popstate', () => {
    if (!settings.open || history.state?.senseSettings) return;
    settings.requestClose();
    if (settings.open) trackSettings();
  });
  settings.addEventListener('close', () => {
    if (history.state?.senseSettings) history.back();
    delete settings.dataset.pick;
  });
  function followLink() {
    const tab = ['#settings', '#providers', '#workspace'].indexOf(location.hash);
    if (tab >= 0) openSettings(tab);
    else if (settings.open) settings.close();
  }
  window.addEventListener('hashchange', followLink);
  followLink();
  return {
    language() {
      language = language === 'en' ? 'zh-CN' : 'en';
      labels();
      openSettings(page);
    },
    useModel(provider, id) {
      const key = JSON.stringify([provider, id]);
      if (!findModel(key)) return;
      if (settings.dataset.pick === 'default') {
        if (savePreference('model', key)) {
          openSettings(0, 'model');
          saveState(t('autoSaved'), true);
        }
      } else {
        active.model = key;
        renderModel();
        settings.close();
      }
    },
    workspace(path) {
      workspacePath = path || t('offline');
      if (page === 2) general();
    },
    updateModels(providers) {
      models = enabledModels(providers);
      if (!findModel(active.model)) active.model = findModel(prefs.model)?.key || '';
      hideMenu();
      renderModel();
      if (page === 0 && settings.open) general();
    },
  };
}
