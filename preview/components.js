// Preview-only compositions. The screen supplies content, actions and available space.
import { screenText } from 'sense/i18n/gallery.zh-CN.ts';
import * as ui from 'sense/components/index.ts';
import { renderAnswer } from 'sense/components/answer.ts';
const { el } = ui;

export function box(style, ...children) {
  const node = el('div', style);
  node.append(...children);
  return node;
}

// Keep the accessible name and both icon slots while the base button shows its spinner.
function withBusyState(btn, leading, trailing) {
  const render = btn.setLoading;
  if (leading) btn.dataset.leading = '';
  if (trailing) btn.dataset.trailing = '';
  btn.setLoading = loading => {
    render(loading);
    if (loading) btn.setAttribute('aria-busy', 'true');
    else {
      btn.removeAttribute('aria-busy');
      if (trailing) btn.append(ui.iconEl(trailing, 'pv-trailing'));
    }
  };
  if (trailing || btn.dataset.loading === 'true') btn.setLoading(btn.dataset.loading === 'true');
  return btn;
}

export function button(label, {compactIcon, ...options} = {}) {
  const btn = withBusyState(ui.createButton(label, options), options.icon);
  if (compactIcon) btn.classList.add('pv-optional-icon');
  return btn;
}

export function newChatButton(label,onClick) {
  const node = button(label,{icon:'newChat',onClick});
  node.classList.add('pv-new-chat');
  return node;
}

// Attach to the shared search input so clear, filter and text share one focus boundary.
export function filteredSearch(search, filter) {
  filter.classList.add('pv-search-filter');
  filter.setAttribute('aria-haspopup', 'listbox');
  search.root.append(filter);
  return search.root;
}

export function accessSubmit(label) {
  return withBusyState(ui.createAccessSubmit(label));
}

export function choiceButton(icon, label, onClick) {
  const btn = ui.createButton(label, {icon, onClick});
  btn.classList.add('pv-choice');
  return withBusyState(btn, icon, 'chevronRight');
}

export function dot(tone = '') {
  return el('span', `ui-dot ${tone}`);
}

export function statusBadge(text, connected = true) {
  return box('ui-status', dot(connected ? '' : 'muted'), text);
}

export function errorStatus(text) {
  const status = ui.createStatus(text, true);
  status.prepend(ui.iconEl('alert'));
  return status;
}

export function errorBar(text, action) {
  return box('ui-alert-bar error', box('pv-inline', ui.iconEl('alert'), text), action);
}

export function tableBody(parent, labels) {
  const table = el('table', 'ui-table');
  const header = table.createTHead().insertRow();
  for (const label of labels) header.append(el('th', '', label));
  parent.append(table);
  return table.createTBody();
}

export function brandIcon(id, size = 'normal') {
  return ui.providerIcon(id, `pv-logo-${size}`);
}

export function directoryItem({id, name, detail, onClick, selected, drilldown}) {
  const item = ui.createSearchItem({title:name, detail, onClick});
  item.prepend(brandIcon(id));
  item.title = name;
  if (selected) item.setAttribute('aria-current', 'true');
  if (drilldown) {
    item.classList.add('pv-drilldown');
    item.append(ui.iconEl('chevronRight', 'pv-trailing'));
  }
  return item;
}

export function customProviderButton(label, onClick) {
  const add = button(screenText.customShort,{icon:'plus',onClick});
  add.ariaLabel = label;
  return add;
}

export function providerEntry(options) {
  const { id, name, detail, status, connected, meta, action, onOpen } = options;
  const identity = el('button', 'ui-provider-identity ui-option');
  identity.type = 'button';
  identity.onclick = onOpen;
  const names = el('span', 'ui-provider-name');
  names.append(el('span', 'ui-row-label', name));
  if (detail) names.append(el('span', 't-caption', detail));
  identity.append(ui.providerIcon(id), names, ui.iconEl('chevronRight'));
  const info = el('div', 'ui-provider-status');
  const connection = el('span', 't-caption', status);
  if (connected) connection.prepend(ui.iconEl('checkCircle'));
  info.append(connection, el('span', 't-caption', meta));
  return box('ui-provider-entry', box('pv-entry-content', identity, info), action);
}

export function confirmDiscard(title) {
  return new Promise(resolve=>ui.openConfirmDialog({
    title, onConfirm:()=>resolve(true), onCancel:()=>resolve(false),
  }));
}

export function settingsHeader(title, dismiss, backAction) {
  const heading = el('h2', 't-title', title);
  heading.tabIndex = -1;
  const back = backAction && ui.createIconButton('chevronLeft', backAction);
  const close = ui.createIconButton('close', dismiss);
  const root = box(back ? 'pv-pref-bar' : 'pv-pref-heading', ...(back ? [back] : []), heading, close);
  return {root, heading, back};
}

// The same group, field widths and action placement in settings and the gallery.
export function settingsPanel(title, rows, submit) {
  const panel = el('section', 'pv-settings');
  if (title) panel.append(el('h3', 'pv-pref-caption', title));
  if (rows.length===1 && rows[0].matches('textarea')) {
    panel.classList.add('pv-document');
    panel.append(rows[0]);
  } else panel.append(box('pv-pref-group', ...rows));
  if (submit) panel.append(box('pv-pref-end', submit));
  return panel;
}

export function numberSetting(label, value, minimum, onChange) {
  const control = Object.assign(ui.createInput(), {inputMode:'numeric', value:String(value)});
  const field = ui.createField(control, {label});
  function validate() {
    const next = Number(control.value);
    if (!/^\d+$/.test(control.value) || !Number.isSafeInteger(next) || next < minimum) {
      field.setError(screenText.minimum(minimum));
      return;
    }
    return next;
  }
  control.oninput = validate;
  control.onkeydown = event => {
    if (event.key==='Enter' && !event.isComposing) control.blur();
  };
  control.onblur = () => {
    const next=validate();
    if (next===undefined) return;
    control.value=String(next);
    if (next!==value) {value=next;onChange(next);}
  };
  field.root.classList.add('pv-pref-number');
  const item = ui.createSettingRow(label, field.root);
  const parts = label.match(screenText.numberUnit);
  if (parts) item.querySelector('.ui-row-label').replaceChildren(parts[1], el('span','pv-pref-unit',parts[2].trim()));
  return item;
}

export function fieldSection(title) {
  const section = ui.createFormSection(title);
  section.classList.add('pv-field-section');
  return section;
}

export function fieldGrid(fields, dense = false) {
  return box(dense ? 'pv-field-grid pv-dense' : 'pv-field-grid', ...fields);
}

export function deviceCode(host, code, counter, copyLabel) {
  return box('pv-code-panel',
    box('pv-code-head', el('span', 't-caption', host), counter),
    box('pv-code-row', el('strong', 'pv-code', code), ui.createCopyButton(() => code, {label:copyLabel})));
}

export function waiting(label) {
  const root = box('pv-waiting', ui.createSpinner(), label);
  root.setAttribute('role', 'status');
  return root;
}

export function iconText(glyph, label, hint) {
  const root = box('pv-icon-text', ui.iconEl(glyph), el('span', 't-value', label));
  root.title = hint;
  return root;
}

function fact(style, {label, value, hint}) {
  const node = box(style, el('span', 't-label', label), el('span', 't-value', value));
  if (hint) node.title = hint;
  return node;
}

// A summary card owns its internal wrapping, controls, facts and footer columns.
export function summaryCard({title, identifier, badges, controls, actions, features, limits, detail, unit, rates}) {
  const name = box('pv-card-name', el('strong', 't-heading', title));
  if (identifier && identifier !== title) name.append(el('code', 'pv-card-id', identifier));
  for (const text of badges) name.append(el('span', 'ui-badge', text));
  const card = box('pv-card', box('pv-card-head', name, box('pv-card-controls', ...controls)));
  if (actions.length) card.append(box('pv-inline', ...actions));
  card.append(
    box('pv-card-specs', box('pv-card-features', ...features), ...limits.map(item => fact('pv-card-limit', item))),
    fact('pv-card-detail', detail),
    box('pv-card-footer', fact('pv-card-unit', unit), box('pv-card-rates', ...rates.map(item => fact('pv-card-rate', item)))),
  );
  return box('pv-card-container', card);
}

export function activityPanels(parts, appearance) {
  const symbols = {done:'check', failed:'close', stopped:'stop'};
  return renderAnswer({parts}, appearance).map((panel, i) => {
    const summary = panel.querySelector('summary');
    summary.querySelector('.ui-details-chev').remove();
    const root = box(panel.className, box('pv-activity-head', ...summary.childNodes), panel.querySelector('.ui-details-body'));
    const meta = root.querySelector('.ui-details-meta');
    if (meta) {
      const {status} = parts[i];
      const glyph = status === 'running' ? ui.createSpinner() : ui.iconEl(symbols[status]);
      meta.dataset.status = status;
      meta.title = meta.ariaLabel = meta.textContent;
      meta.setAttribute('role', 'img');
      meta.replaceChildren(glyph);
    }
    return root;
  });
}

export function colorChip(key) {
  const chip = el('span', 'pv-ink');
  chip.style.backgroundColor = `var(--${key})`;
  chip.title = '--' + key;
  return chip;
}

export function spaceBar(step) {
  const bar = el('div', 'pv-space');
  bar.style.width = `var(--sp-${step})`;
  return bar;
}

export function composerQuote(composer, text, onClear) {
  const quote = ui.createQuoteBar(text,()=>{
    quote.setText('');
    onClear?.();
    composer.focus();
  });
  composer.root.prepend(quote.root);
  return quote;
}

export function messageActions({text,copyLabel,quoteLabel,onQuote}) {
  return box('pv-message-actions',ui.createCopyButton(()=>text,{label:copyLabel}),
    ui.createIconButton('quote',{label:quoteLabel,onClick:onQuote}));
}

export function modelLedger({name,states,toggle,open,features,limits,rates}) {
  const heading = box('pv-ledger-name',el('strong','t-heading',name),
    ...states.map(text=>el('span','pv-ledger-state',text)));
  const link = el('button','pv-ledger-open');
  link.type='button';
  link.setAttribute('aria-haspopup','dialog');
  link.onclick=open;
  link.append(heading,box('pv-ledger-features',...features),
    box('pv-ledger-grid',...limits.map(item=>fact('pv-ledger-cell',item))),
    box('pv-ledger-grid',...rates.map(item=>fact('pv-ledger-cell',item))));
  return box('pv-ledger',link,box('pv-ledger-toggle',toggle));
}
