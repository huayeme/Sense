import { typeClass, typeElement } from '../atoms/typography.ts';
import type { Turn, Part, Appearance } from '../index.ts';
import { renderMarkdown } from './markdown.ts';
import { i18n } from '../i18n/index.ts';
import { el, iconEl } from './index.ts';

let sequence = 0;
function markdown(part: Part, partial: boolean) {
  const panel = typeElement('div', 'body', 'markdown sense-prose');
  const index = ++sequence;
  return { panel, update() { panel.innerHTML = renderMarkdown(part.text, index, partial); } };
}

function applyDetail(panel: HTMLDetailsElement, appearance: Appearance) {
  const thinking = panel.hasAttribute('data-thinking');
  const mode = thinking ? appearance.reading?.thinking ?? (appearance.thinking ? 'expanded' : 'off')
    : appearance.reading?.tools ?? appearance.tools;
  panel.hidden = mode === 'off';
  panel.open = mode === 'expanded';
}

function detail(part: Exclude<Part, {role: 'assistant'}>, appearance: Appearance) {
  const panel = el('details', `ui-details ${typeClass('secondary')}`);
  const summary = el('summary');
  const arrow = el('span', 'ui-details-chev');
  arrow.append(iconEl('chevronRight'));
  const body = el('div', 'ui-details-body');
  panel.append(summary, body);
  summary.append(arrow);
  if (part.role === 'thinking') {
    panel.dataset.thinking = '';
    applyDetail(panel, appearance);
    summary.append(i18n.settings.thinking);
    return { panel, update() { body.textContent = part.text; } };
  }
  applyDetail(panel, appearance);
  const meta = el('span', 'ui-details-meta');
  summary.append(el('span', 'ui-details-badge', part.name), meta);
  const output = el('pre', typeClass('code'));
  body.append(i18n.chat.toolInput, el('pre', typeClass('code'), JSON.stringify(part.args, null, 2)), i18n.chat.toolOutput, output);
  return { panel, update() {
    panel.classList.toggle('running', part.status === 'running');
    panel.classList.toggle('error', part.status === 'failed');
    meta.textContent = i18n.chat.toolStatus[part.status];
    output.textContent = part.text;
  } };
}

const streams = new WeakMap<Turn, {cursor: HTMLElement; updates: Map<Part, () => void>}>();

export function updateAnswer(turn: Turn, part: Part, appearance: Appearance) {
  const stream = streams.get(turn);
  if (!stream) return;
  let update = stream.updates.get(part);
  if (!update) {
    const view = part.role === 'assistant' ? markdown(part, true) : detail(part, appearance);
    stream.cursor.before(view.panel);
    update = view.update;
    stream.updates.set(part, update);
  }
  update();
}

export function renderAnswer(turn: Turn, appearance: Appearance) {
  if (turn.pending) {
    const cursor = el('span', 'ui-reply-cursor');
    const fragment = document.createDocumentFragment();
    fragment.append(cursor);
    streams.set(turn, { cursor, updates: new Map() });
    for (const part of turn.parts) updateAnswer(turn, part, appearance);
    return [fragment];
  }
  return turn.parts.map(part => {
    const view = part.role === 'assistant' ? markdown(part, false) : detail(part, appearance);
    view.update();
    return view.panel;
  });
}

export function syncAnswerAppearance(root: HTMLElement, appearance: Appearance) {
  for (const panel of root.querySelectorAll<HTMLDetailsElement>('.ui-details')) {
    applyDetail(panel, appearance);
  }
}
