import type { DraftFile } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { createTemplates, type TemplateActions } from './templates.ts';
import { createStatus, beginEntry, createAttachmentBar, el, iconEl, openPopoverMenu, providerIcon } from './index.ts';

type Choice = { value: string; label: string; providerId?: string };
type Group<T> = { label?: string; items: T[] };

interface ComposerOptions extends TemplateActions {
  dropTarget: HTMLElement;
  attachments: ReturnType<typeof createAttachmentBar<DraftFile>>;
  empty: boolean;
  onDraft(text: string): void;
  onSend(text: string, files: DraftFile[]): void;
  onStop(): void;
  onConfigureModel(): void | Promise<void>;
  onUnavailable(message: string): void;
}

// A layout breakpoint says nothing about the keyboard. Preserve native editing
// for IME events, visible software keyboards and unidentified Enter events.
function isSendKey(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return false;
  const { virtualKeyboard } = navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRectReadOnly } };
  return !virtualKeyboard?.boundingRect.height;
}

function modelChoice(kind: 'model' | 'thinking') {
  const button = el('button', kind === 'model' ? 'ui-model-btn' : 'ui-thinking-btn');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  const label = el('span', 'ui-message-choice-label');
  const badge = kind === 'thinking' ? iconEl('lightbulb') : el('span');
  button.append(badge, label, iconEl('chevronDown'));
  return { button, label, badge };
}

function composerSkeleton() {
  const root = el('div', 'ui-composer-skeleton');
  root.ariaHidden = 'true';
  const toolbar = el('div', 'ui-composer-bar');
  const left = el('div', 'ui-composer-left');
  const right = el('div', 'ui-composer-right');
  left.append(el('span'), el('span', 'ui-skeleton-model'), el('span', 'ui-skeleton-thinking'));
  right.append(el('span'));
  toolbar.append(left, right);
  root.append(el('div', 'ui-skeleton-input'), toolbar);
  return root;
}

export function createComposer<M extends Choice, T extends Choice>({
  dropTarget, attachments, empty, templates, createTemplate, onDraft, onSend, onStop, onConfigureModel, onUnavailable,
}: ComposerOptions) {
  const root = el('div', 'ui-message-field ui-composer');
  root.toggleAttribute('data-empty', empty);
  const input = el('textarea', 'ui-message-input');
  input.rows = 1;
  input.ariaLabel = i18n.chat.message;

  const model = modelChoice('model');
  const thinking = modelChoice('thinking');
  const pill = el('div', 'ui-model-pill');
  pill.append(model.button, thinking.button);
  const bar = el('div', 'ui-composer-bar');
  const left = el('div', 'ui-composer-left');
  left.append(attachments.addButton, pill);
  const right = el('div', 'ui-composer-right');
  const send = el('button', 'ui-icon-btn ui-send-button');
  send.type = 'button';
  right.append(send);
  bar.append(left, right);
  const skeleton = composerSkeleton();
  skeleton.hidden = true;
  const status = createStatus(i18n.chat.compacting);
  status.hidden = true;
  const menu = createTemplates({ templates, createTemplate }, !empty, value => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    focus();
  });
  root.append(attachments.root, status, menu.root, input, bar, skeleton);

  let selectedModel: M | undefined, hint = '', running = false, archived = false, loading = false;
  let canStop = false, retryModel = false;
  function focus() { input.focus({ preventScroll: true }); }
  function syncSend() {
    send.disabled = running ? !canStop : !selectedModel || loading || (!input.value.trim() && !attachments.files.length);
    if (!running) send.title = hint || i18n.chat.send;
  }

  input.oninput = () => {
    onDraft(input.value);
    menu.update(input.value, running, !status.hidden);
    syncSend();
  };
  input.onkeydown = event => {
    if (!isSendKey(event)) return;
    event.preventDefault();
    if (event.repeat || running) return;
    if (retryModel) return model.button.focus();
    if (!selectedModel && input.value.trim() && hint) return onUnavailable(hint);
    send.click();
  };
  send.onclick = () => running ? onStop() : onSend(input.value.trim(), attachments.files);
  attachments.root.oninput = () => { syncSend(); focus(); };
  root.onpaste = event => {
    if (archived || !event.clipboardData) return;
    const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (!images.length) return;
    event.preventDefault();
    attachments.addFiles(images);
  };
  dropTarget.ondragover = event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    const blocked = archived || root.inert;
    event.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
    root.toggleAttribute('data-drop-active', !blocked);
  };
  dropTarget.ondragleave = event => {
    if (!(event.relatedTarget instanceof Node) || !dropTarget.contains(event.relatedTarget)) root.removeAttribute('data-drop-active');
  };
  dropTarget.ondrop = event => {
    root.removeAttribute('data-drop-active');
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (archived || root.inert) return;
    const files = Array.from(event.dataTransfer.items)
      .filter(entry => entry.kind === 'file' && !entry.webkitGetAsEntry?.()?.isDirectory)
      .map(entry => entry.getAsFile()).filter(file => file !== null);
    if (files.length) attachments.addFiles(files);
  };

  function setModel(options: { retry?: boolean; groups?: Group<M>[]; choice?: M; label: string; hint?: string; onChange(choice: M): void }) {
    const { groups, choice, label, onChange } = options;
    selectedModel = choice;
    retryModel = !!options.retry;
    hint = options.hint ?? '';
    model.button.setAttribute('aria-haspopup', groups ? 'listbox' : 'dialog');
    model.button.title = hint || i18n.chat.selectModel;
    model.label.textContent = label;
    model.badge.remove();
    model.badge = choice?.providerId ? providerIcon(choice.providerId) : el('span');
    if (choice?.providerId) model.button.prepend(model.badge);
    model.button.classList.toggle('ui-retry', !!options.retry);
    if (options.retry) {
      model.button.removeAttribute('aria-haspopup');
      model.badge = iconEl('alertCircle', 'ui-entry-error');
      model.button.prepend(model.badge);
    }
    model.button.onclick = async () => {
      if (options.retry) {
        const finish = beginEntry(model.button);
        if (!finish) return;
        try { await onConfigureModel(); } finally { finish(); }
        return;
      }
      if (!groups) return onConfigureModel();
      openPopoverMenu({ trigger: model.button, searchable: true, searchPlaceholder: i18n.chat.searchModels,
        verticalAnchor: root, above: true, value: choice?.value, groups, onSelect: onChange });
    };
    syncSend();
  }

  function setThinking(options: { items: T[]; current: T; unconfigured: boolean; onChange(choice: T): void }) {
    const { items, current, unconfigured, onChange } = options;
    thinking.button.setAttribute('aria-haspopup', 'listbox');
    thinking.button.ariaLabel = i18n.ui.withMeta(i18n.chat.thinking, current.label);
    thinking.button.title = unconfigured ? '' : i18n.chat.thinking;
    thinking.button.hidden = items.length <= 1;
    thinking.badge.hidden = !unconfigured;
    thinking.label.textContent = current.value === 'auto' ? i18n.settings.shortDefault : current.label;
    thinking.button.onclick = () => openPopoverMenu({
      trigger: thinking.button, alignItems: 'center', verticalAnchor: root, above: true, value: current.value, groups: [{ items }], onSelect: onChange,
    });
  }

  function update(state: {
    draft: string; placeholder: string; archived: boolean; loading: boolean; waiting: boolean;
    blocked: boolean; running: boolean; compacting: boolean; canStop: boolean;
  }) {
    ({ running, archived, loading, canStop } = state);
    if (input.value !== state.draft) input.value = state.draft;
    input.placeholder = state.placeholder;
    status.hidden = !state.compacting;
    menu.update(input.value, running, state.compacting);
    root.inert = state.blocked;
    root.ariaBusy = String(state.waiting);
    skeleton.hidden = !state.waiting;
    model.button.disabled = running;
    thinking.button.disabled = loading || running;
    send.title = send.ariaLabel = state.compacting ? i18n.chat.stopCompacting : running ? i18n.chat.stop : i18n.chat.send;
    send.toggleAttribute('data-stop', running);
    send.replaceChildren(iconEl(running ? 'stop' : 'send'));
    syncSend();
  }

  function dispose() { attachments.root.oninput = null; }
  return { root, focus, setModel, setThinking, update, dispose };
}
