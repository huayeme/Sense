// Preview-only compositions. The screen supplies content, actions and available space.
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

export function accessSubmit(label) {
  return withBusyState(ui.createAccessSubmit(label));
}

export function choiceButton(icon, label, onClick, featured = false) {
  const btn = ui.createButton(label, {icon, onClick});
  btn.classList.add('pv-choice');
  if (featured) btn.classList.add('pv-featured');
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

export function providerEntry(options) {
  const entry = ui.createProviderEntry(options);
  const [identity, status] = entry.children;
  entry.prepend(box('pv-entry-content', identity, status));
  return entry;
}

export function settingsPanel(title, rows, actions) {
  const panel = ui.createFormSection(title);
  panel.classList.add('pv-settings');
  panel.append(...rows);
  if (actions) panel.append(ui.createActionBar({...actions, wrap:true}));
  return panel;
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

export function modelRow({title, identifier, badges, controls, features, limits, detail, unit, rates}) {
  const name = box('pv-model-name', el('strong','t-heading',title));
  if (identifier && identifier !== title) name.append(el('code','t-caption',identifier));
  for (const badge of badges) name.append(el('span','ui-badge',badge));
  const row = box('pv-model-row',
    box('pv-card-head',name,box('pv-card-controls',...controls)),
    box('pv-model-info',box('pv-model-features',...features),
      box('pv-model-limits',...limits.map(item=>fact('pv-card-limit',item))),fact('pv-card-detail',detail)),
    box('pv-model-pricing',el('span','t-caption',unit.label+' · '+unit.value),
      box('pv-model-rates',...rates.map(item=>fact('pv-card-rate',item)))));
  return box('pv-card-container',row);
}

export function phoneModel({name,subtitle,preferred,current,toggle,open,defaultText,currentText}) {
  const title = box('pv-phone-title',el('span','t-heading',name));
  for (const [active,glyph,label] of [[preferred,'star',defaultText],[current,'check',currentText]]) {
    if (!active) continue;
    const marker = el('span','pv-phone-mark');
    marker.setAttribute('role','img');
    marker.ariaLabel = marker.title = label;
    marker.append(ui.iconEl(glyph));
    title.append(marker);
  }
  const link = el('button','pv-phone-link');
  link.type='button';
  link.setAttribute('aria-haspopup','dialog');
  link.append(box('pv-phone-copy',title,el('span','t-caption',subtitle)),ui.iconEl('chevronRight'));
  link.onclick=open;
  return box('pv-phone-item',link,toggle);
}

export function phoneComparison({name,states,toggle,open,features,limits,rates,unit}) {
  const heading = box('pv-compare-heading',el('strong','t-heading',name),
    ...states.map(text=>el('span','pv-compare-state',text)));
  const link = el('button','pv-compare-link');
  link.type='button';
  link.setAttribute('aria-haspopup','dialog');
  link.onclick=open;
  link.append(heading,ui.iconEl('chevronRight'));
  const info = box('pv-compare-info',box('pv-compare-abilities',...features),
    box('pv-compare-limits',...limits.map(item=>fact('pv-compare-limit',item))),
    box('pv-compare-cost',el('span','t-caption',unit),
      box('pv-compare-prices',...rates.map(item=>fact('pv-compare-rate',item)))));
  info.onclick=()=>{if(!window.getSelection()?.toString()) open();};
  return box('pv-phone-item pv-compare',box('pv-compare-header',link,toggle),info);
}

export function modelLedger({name,states,toggle,open,features,limits,rates}) {
  const heading = box('pv-ledger-name',el('strong','t-heading',name),
    ...states.map(text=>el('span','pv-compare-state',text)));
  const link = el('button','pv-ledger-open');
  link.type='button';
  link.setAttribute('aria-haspopup','dialog');
  link.onclick=open;
  link.append(heading,box('pv-ledger-features',...features),
    box('pv-ledger-grid',...[...limits,...rates].map(item=>fact('pv-ledger-cell',item))));
  return box('pv-phone-item pv-ledger',link,box('pv-ledger-toggle',toggle));
}
