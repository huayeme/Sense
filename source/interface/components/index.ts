import { typeClass, typeElement } from '../atoms/typography.ts';
import type { SettingsEntry } from '../organisms/settings-navigation.tsx';
import type { Turn } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { drawings } from '../icons/desk.ts';
import { iconMarkup, spinnerAttributes, type IconSize } from '../atoms/icon-shape.ts';

type Attachment = NonNullable<Turn['attachments']>[number];

interface ButtonOptions {
  variant?: 'primary' | 'danger' | 'destructive' | 'ghost' | 'secondary' | 'plain'; icon?: string; disabled?: boolean;
  type?: 'button' | 'submit'; onClick?: (event: MouseEvent) => void;
  popup?: 'menu';
}
interface IconOptions {
  variant?: 'destructive';
  label?: string; disabled?: boolean; onClick?: (event: MouseEvent) => void;
}
interface SwitchOptions {
  checked?: boolean; disabled?: boolean; label?: string; onChange?: (checked: boolean) => void;
}
interface ChoiceOptions<V extends string = string> {
  options: { value: V; label: string; disabled?: boolean }[];
  value: V; label?: string; onChange?: (value: V) => void;
}
interface ConfirmOptions {
  content?: HTMLElement;
  title: string; description?: string; action: string; tone: 'danger' | 'destructive' | 'primary';
  onConfirm(): void | Promise<void>; failure?: string; onCancel?: () => void;
}
interface FormActions {
  submit: HTMLButtonElement; secondary?: HTMLElement; isDirty: () => boolean;
}
export interface SearchOptions<T extends SearchItem = SearchItem> {
  mountField: typeof import('../screens/settings.js').mountSearchField;
  title?: string; placeholder?: string; initialQuery?: string;
  search: (query: string) => {
    label: string; icon?: string; items: T[]; loading?: boolean; failure?: { label: string; retry(): void };
  }[];
  prepare?(item: T, button: HTMLButtonElement, select: () => void): boolean;
  onSelect: (item: T) => void; onClose?: () => void;
}
export interface SearchItem { identity?: object; title: string; detail?: string; meta?: string; icon?: string }
interface Page {
  title: string; refreshParent?: boolean; scroll?: boolean;
  render(container: HTMLElement, page: PageContext): void;
  beforeLeave?: () => Promise<boolean>;
  onBack?: () => void; isDirty?: () => boolean; onEscape?: () => boolean;
}
interface PageContext {
  back(): Promise<boolean>;
}

type Buttons = HTMLElement | (HTMLElement | null | undefined)[];

type MenuItem = { value: string; label: string; icon?: string };

interface Category extends SettingsEntry {
  startsGroup?: boolean;
  onSearch?(query: string): void;
}
export interface SettingsNavigationOptions {
  header: HTMLElement; home: HTMLElement; categories: Category[];
  select(id: string, query: string): void;
  back(): void; close(): void;
}
interface SettingsNavigationView {
  update(title: string, canGoBack: boolean, active?: string): void;
  dispose(): void;
}
interface Navigation {
  title: string; background: HTMLElement; compact: MediaQueryList; categories: Category[];
  mountNavigation(options: SettingsNavigationOptions): SettingsNavigationView;
  onLeave(): void; confirmDiscard(): Promise<boolean>;
  renderContent(content: HTMLElement, id: string): void;
}
export type Modal = ReturnType<typeof createNavigationModal>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string | number) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

export function createTopbar(left: HTMLElement[], right: HTMLElement[], kind?: 'sidebar' | 'chat') {
  const bar = el('header', 'ui-topbar');
  if (kind) bar.classList.add('ui-topbar-' + kind);
  const start = el('div', 'ui-topbar-start');
  const end = el('div', 'ui-topbar-end');
  start.append(...left);
  end.append(...right);
  bar.append(start, end);
  return bar;
}

export function createSpinner(label?: string) {
  const attributes = spinnerAttributes();
  const spinner = el('span', `ui-spinner ${attributes.className}`);
  spinner.dataset.size = attributes['data-size'];
  if (label) {
    spinner.setAttribute('role', 'status');
    spinner.ariaLabel = label;
  } else spinner.ariaHidden = 'true';
  return spinner;
}

// Keep the trigger in the tab order and reserve its original space while waiting.
export function beginEntry(button: HTMLButtonElement, controller?: AbortController) {
  if (button.ariaBusy === 'true') return;
  const observer = controller && new MutationObserver(() => {
    if (!button.isConnected || button.closest('[hidden]')) controller.abort();
  });
  observer?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  const label = button.querySelector('.ui-btn-label, .ui-search-item-detail');
  if (label && button.dataset.caption !== undefined) label.textContent = button.dataset.caption;
  button.querySelector('.ui-entry-error[role=alert]')?.remove();
  button.classList.remove('ui-retry');
  button.ariaBusy = button.ariaDisabled = 'true';
  const spinner = createSpinner(i18n.chat.loading);
  const timer = setTimeout(() => {
    button.classList.add('ui-wait');
    button.append(spinner);
  }, 120);
  return (failure?: string) => {
    observer?.disconnect();
    clearTimeout(timer);
    spinner.remove();
    button.classList.remove('ui-wait');
    button.ariaBusy = button.ariaDisabled = null;
    if (failure) entryFailure(button, failure);
  };
}

function entryFailure(button: HTMLButtonElement, failure: string) {
  const label = button.querySelector('.ui-btn-label, .ui-search-item-detail');
  button.querySelector('.ui-entry-error[role=alert]')?.remove();
  button.classList.add('ui-retry');
  const error = el('span', 'ui-entry-error');
  error.setAttribute('role', 'alert');
  error.append(iconEl('alertCircle'), el('span', 'ui-live-message', failure));
  if (label) {
    button.dataset.caption ??= label.textContent;
    label.textContent = i18n.chat.retry;
  }
  button.prepend(error);
}

function skBar() {
  return el('span', 'ui-sk');
}

function skComposer() {
  const card = el('div', 'sk-composer');
  card.append(el('span', 'ui-sk sk-home-input'));
  return card;
}

export function createSkeleton(kind: 'home' | 'sidebar' | 'search',
  options: { omitHeader?: boolean } = {}) {
  const root = el('div', 'ui-placeholder ' + kind);
  root.setAttribute('role', 'status');
  root.ariaLabel = i18n.chat.loading;

  if (kind === 'home') {
    const standalone = !options.omitHeader;
    if (standalone) {
      root.classList.add('sense-chat-pane');
      root.append(createTopbar([skBar(), skBar()], [skBar()], 'chat'));
    } else root.classList.add('sense-chat-body', 'empty-mode');
    const body = standalone ? el('div', 'sense-chat-body empty-mode') : root;
    const greeting = el('div', 'sk-greeting');
    const title = el('span', 'ui-sk sk-greeting-title');
    const desk = el('span', 'ui-sk sk-desk');
    greeting.append(title, desk);
    body.append(greeting, skComposer());
    if (standalone) root.append(body);
  }

  if (kind === 'sidebar') {
    const topbar = createTopbar([skBar()], [skBar()], 'sidebar');
    const create = el('div', 'sense-side-new');
    create.append(skBar());
    const list = el('div', 'sense-side-list');
    const group = typeElement('div', 'secondary', 'sense-side-group');
    group.append(skBar());
    const row = el('div', 'ui-session-row');
    const icon = skBar();
    icon.classList.add('ui-sk-icon');
    const main = el('span', 'ui-session-main');
    const title = el('span', 'ui-session-title');
    title.append(skBar());
    const time = typeElement('span', 'caption', 'ui-session-time');
    time.append(skBar());
    main.append(title, time);
    const actions = el('span', 'ui-session-actions');
    actions.append(skBar());
    row.append(icon, main, actions);
    list.append(group, row);
    const foot = el('div', 'sense-side-foot');
    const avatar = skBar();
    avatar.classList.add('ui-sk-avatar');
    const user = skBar();
    user.classList.add('sk-user');
    foot.append(avatar, user);
    foot.append(skBar());
    root.append(topbar, create, list, foot);
  }

  if (kind === 'search') {
    const row = el('div', 'ui-search-item');
    const icon = skBar();
    icon.classList.add('ui-sk-icon');
    const copy = el('span', 'ui-search-item-copy');
    const title = el('span', 'ui-search-item-title');
    title.append(skBar());
    copy.append(title);
    const meta = skBar();
    row.append(icon, copy, meta);
    root.append(row);
  }
  return root;
}

export function createException(kind: keyof typeof drawings, recover: () => void) {
  const [title, detail] = i18n.recovery[kind];
  const root = el('section', 'ui-exception');
  const message = typeElement('h2', 'title', '', title);
  message.setAttribute('role', 'alert');
  root.append(Object.assign(el('img'), { src: drawings[kind], alt: '' }), message);
  root.append(typeElement('p', 'secondary', '', detail));
  const buttons = el('div');
  const action = kind === 'missing' ? i18n.recovery.back : kind === 'expired' ? i18n.recovery.login : i18n.chat.retry;
  buttons.append(createButton(action, { variant: 'primary', onClick: recover }));
  root.append(buttons);
  return root;
}

export function createStatus(message: string, error = false) {
  const status = typeElement('p', 'secondary', error ? 'ui-field-error' : '', message);
  status.setAttribute('role', error ? 'alert' : 'status');
  return status;
}

export function iconEl(name: string, className = '', size?: IconSize) {
  const span = el('span', className ? `ui-icon ${className}` : 'ui-icon');
  span.innerHTML = iconMarkup(name, size);
  return span;
}

export function createButton(label: string, config?: ButtonOptions) {
  const { variant = 'secondary', ...options } = config ?? {};
  return makeButton(label, `ui-btn ${variant}`, options);
}

export function createAccessSubmit(label: string) {
  return makeButton(label, 'ui-btn ui-access-submit', { type: 'submit' });
}

function makeButton(label: string, classes: string, config: Omit<ButtonOptions, 'variant'>) {
  const { icon = '', disabled = false, type = 'button', onClick, popup } = config;
  const btn = el('button', `${classes} ${typeClass('label')}`);
  const caption = el('span', 'ui-btn-label', label);
  btn.type = type;
  if (popup) {
    btn.setAttribute('aria-haspopup', popup);
    btn.setAttribute('aria-expanded', 'false');
  }
  if (icon) btn.append(iconEl(icon));
  if (label) btn.append(caption);
  btn.disabled = disabled;
  let spinner: HTMLElement | undefined;
  let wasDisabled = disabled;
  function setLoading(busy: boolean) {
    if (busy === !!spinner) return;
    if (busy) {
      wasDisabled = btn.disabled;
      spinner = createSpinner();
      btn.append(spinner);
      btn.setAttribute('aria-busy', 'true');
    } else {
      spinner?.remove();
      spinner = undefined;
      btn.removeAttribute('aria-busy');
    }
    btn.dataset.loading = String(busy);
    btn.disabled = busy || wasDisabled;
  }

  if (onClick) btn.onclick = onClick;
  return Object.assign(btn, {
    setLoading,
    setLabel(next: string) { caption.textContent = next; },
  });
}

export function createIconButton(icon: string, config?: IconOptions) {
  const { label = '', disabled = false, onClick, variant } = config ?? {};
  const btn = el('button', variant ? `ui-icon-btn ${variant}` : 'ui-icon-btn');
  btn.type = 'button';
  btn.disabled = disabled;
  if (label) btn.title = btn.ariaLabel = label;
  btn.append(iconEl(icon));
  if (onClick) btn.onclick = onClick;
  return btn;
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }

  const field = el('textarea', 'ui-clipboard-field'),
    previous = document.activeElement;
  field.readOnly = true;
  field.value = text;
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}
const copyTimers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();
function announce(message: string, urgent = false) {
  const role = urgent ? 'alert' : 'status';
  let region = document.querySelector<HTMLElement>(`.ui-live-message[role="${role}"]`);
  if (!region) {
    region = el('span', 'ui-live-message');
    region.setAttribute('role', role);
    document.body.append(region);
  }
  region.textContent = '';
  requestAnimationFrame(() => { region.textContent = message; });
}

export async function copyFeedback(button: HTMLButtonElement, text: string) {
  const copied = await copyText(text);
  if (!button.isConnected) return;
  if (!copied) {
    const dialog = el('dialog', 'ui-dialog');
    const field = createTextarea();
    field.readOnly = true;
    field.value = text;
    field.ariaLabel = dialog.ariaLabel = i18n.markdown.manualCopy;
    dialog.append(typeElement('h3', 'subtitle', '', i18n.markdown.manualCopy), field,
      createButton(i18n.ui.close, { onClick: () => dialog.close() }));
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    field.focus();
    field.select();
    return;
  }
  clearTimeout(copyTimers.get(button));
  announce(i18n.markdown.copied);
  button.toggleAttribute('data-copied', true);
  const icon = button.querySelector('.ui-icon, svg');
  const check = iconEl('check');
  icon?.replaceWith(check);
  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied');
    check.replaceWith(iconEl('copy'));
  }, 2000));
}

export function createInput() {
  return el('input', `ui-input ${typeClass('body')}`);
}

export function createTextarea() {
  return el('textarea', `ui-textarea ${typeClass('body')}`);
}

function createCheckbox({ label, onChange }: Required<Pick<SwitchOptions, 'label' | 'onChange'>>) {
  const input = el('input', 'ui-checkbox');
  input.type = 'checkbox';
  input.title = input.ariaLabel = label;
  input.onchange = () => onChange?.(input.checked);
  return input;
}

export function createSwitch(config?: SwitchOptions) {
  const { checked = false, disabled = false, label = '', onChange } = config ?? {};
  const wrap = el('label', 'ui-switch');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.disabled = disabled;
  if (label) input.ariaLabel = label;
  input.onchange = () => onChange?.(input.checked);
  input.setAttribute('role', 'switch');
  const track = el('span', 'ui-switch-track');
  wrap.append(input, track);
  return { root: wrap, input };
}

export function createSegmented<V extends string>(config: ChoiceOptions<V>) {
  const { options, value, label = '', onChange } = config;
  const group = el('div', 'ui-segmented');
  group.setAttribute('role', 'radiogroup');
  if (label) group.ariaLabel = label;
  let current = value;
  const buttons = options.map(opt => {
    const btn = el('button', typeClass('label'));
    btn.type = 'button';
    btn.disabled = opt.disabled ?? false;
    btn.setAttribute('role', 'radio');
    btn.append(el('span', '', opt.label));
    btn.onclick = () => {
      if (current === opt.value) return;
      current = opt.value;
      sync();
      onChange?.(current);
    };
    group.append(btn);
    return { btn, value: opt.value };
  });
  function sync() {
    const selected = buttons.find(item => item.value === current);
    const tabStop = selected && !selected.btn.disabled ? selected : buttons.find(item => !item.btn.disabled);
    for (const item of buttons) {
      item.btn.setAttribute('aria-checked', String(item === selected));
      item.btn.tabIndex = item === tabStop ? 0 : -1;
    }
  }
  group.onkeydown = event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key];
    if (!step) return;
    const enabled = buttons.filter(item => !item.btn.disabled);
    const index = enabled.findIndex(item => item.btn === event.target);
    if (index < 0) return;
    event.preventDefault();
    const next = enabled[(index + step + enabled.length) % enabled.length].btn;
    next.focus();
    next.click();
  };
  sync();
  return { root: group };
}

let fieldSequence = 0;
export function createField(control: HTMLElement, { label, showLabel = false }: {label?: string; showLabel?: boolean} = {}) {
  const wrap = el('div', 'ui-field');
  const errEl = typeElement('div', 'secondary', 'ui-field-error');
  errEl.setAttribute('role', 'alert');
  const inputTarget = control.matches?.('input, textarea') ? control : control.querySelector<HTMLElement>('input, textarea');

  errEl.id = 'field-error-' + ++fieldSequence;
  if (inputTarget) {
    inputTarget.setAttribute('aria-describedby', errEl.id);
    if (label && showLabel) {
      inputTarget.id ||= 'field-' + fieldSequence;
      const caption = typeElement('label', 'label', 'ui-field-label', label);
      caption.htmlFor = inputTarget.id;
      wrap.append(caption);
    } else if (label) inputTarget.ariaLabel = label;
  }

  inputTarget?.addEventListener('input', () => setError(''));

  function setError(msg: string) {
    errEl.replaceChildren();
    if (msg) {
      errEl.append(iconEl('alert'), el('span', '', msg));
      errEl.hidden = false;
      inputTarget?.setAttribute('aria-invalid', 'true');
    } else {
      errEl.hidden = true;
      inputTarget?.removeAttribute('aria-invalid');
    }
  }

  wrap.append(control, errEl);
  setError('');
  function fail(message: string) {
    setError(message);
    inputTarget?.focus({ preventScroll: true });
    wrap.scrollIntoView({ block: 'nearest', container: 'nearest' });
  }
  return { root: wrap, setError, fail };
}

export function createCopyButton(text: () => string, { label }: { label: string }) {
  function onClick() { void copyFeedback(button, text()); }
  const button = createIconButton('copy', { label, onClick });
  return button;
}

export function createPageControl(label: string, onClick: () => void) {
  const button = createButton(label, { variant: 'ghost', onClick });
  const root = el('div', 'ui-page-control');
  root.append(button);
  return { root, setLoading: button.setLoading, get loading() { return button.disabled; } };
}

export function createTimelinePlaceholder(loading: boolean, retry: () => void) {
  if (!loading) {
    const root = el('div', 'ui-timeline-failure');
    root.append(createStatus(i18n.chat.loadFailed), createButton(i18n.chat.retry, { variant: 'plain', onClick: retry }));
    return root;
  }
  const root = el('div', 'ui-timeline-skeleton');
  root.setAttribute('role', 'status');
  root.ariaLabel = i18n.chat.loading;
  for (const count of [3, 2]) {
    const lines = el('div', 'ui-timeline-lines');
    for (let i = 0; i < count; i++) lines.append(el('span'));
    root.append(el('div', 'ui-timeline-bubble'), lines);
  }
  return root;
}

export function createInlineEditor({ label, text, draft = text, onInput, action = i18n.chat.send, onSave, onClose }: {
  draft?: string; onInput?(value: string): void;
  label: string; text: string; action?: string; onSave(text: string): void | Promise<void>; onClose(): void;
}) {
  const root = el('div', 'ui-section');
  const input = createTextarea();
  input.ariaLabel = label;
  input.rows = 3;
  input.value = draft;
  const cancel = createButton(i18n.chat.cancel, { variant: 'plain', onClick: onClose });
  const send = createButton(action, { variant: 'primary', disabled: true,
    async onClick() {
      if (input.readOnly) return;
      input.readOnly = cancel.disabled = true;
      send.setLoading(true);
      try { await onSave(input.value.trim()); }
      finally {
        input.readOnly = cancel.disabled = false;
        send.setLoading(false);
        if (input.isConnected) input.focus();
      }
    } });
  function sync() { send.disabled = !input.value.trim() || input.value.trim() === text; }
  input.oninput = () => { onInput?.(input.value); sync(); };
  sync();
  root.onkeydown = event => {
    if (event.key !== 'Escape' || event.isComposing || input.readOnly) return;
    event.preventDefault();
    onClose();
  };
  root.append(input, createActionBar({ right: [cancel, send] }));
  return { root, focus() {
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  } };
}

export function createSectionForm(field: HTMLElement, actions: HTMLElement[], onSubmit: () => void) {
  const form = el('form', 'ui-section');
  const line = el('div', 'ui-section-head');
  const footer = el('div', 'ui-section-actions');
  footer.append(...actions);
  line.append(field, footer);
  form.onsubmit = event => {
    event.preventDefault();
    onSubmit();
  };
  form.append(line);
  return form;
}

export function attachmentSize(bytes: number) {
  const units = i18n.ui.units;
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return i18n.ui.fileSize(Number(bytes.toFixed(1)), units[unit]);
}

export function createAttachmentBar(files: Attachment[]) {
  const root = el('div', 'ui-attachments');
  root.setAttribute('role', 'group');
  root.ariaLabel = i18n.ui.attachment;
  for (const file of files) {
    const item = el('div', 'ui-attachment');
    const info = el('div', 'ui-attachment-info');
    info.title = file.name;
    const name = typeElement('span', 'body', 'ui-attachment-name');
    const dot = file.name.lastIndexOf('.');
    const split = dot > 0 ? dot : file.name.length;
    name.append(el('span', '', file.name.slice(0, split)));
    if (dot > 0) name.append(el('span', '', file.name.slice(split)));
    info.append(name, typeElement('span', 'caption', '', attachmentSize(file.size)));
    const icon = iconEl('fileText', 'ui-attachment-icon');
    item.append(icon, info);
    if (file.type?.startsWith('image/')) {
      const local = file instanceof Blob;
      const thumb = el('span', 'ui-attachment-thumb');
      const image = el('img');
      image.alt = '';
      if (!local) image.loading = 'lazy';
      image.onload = () => { if (local) URL.revokeObjectURL(image.src); };
      image.onerror = () => {
        if (local) URL.revokeObjectURL(image.src);
        thumb.replaceWith(icon);
      };
      thumb.append(image);
      icon.replaceWith(thumb);
      image.src = local ? URL.createObjectURL(file) : file.previewUrl;
    }
    root.append(item);
  }
  root.scrollTop = root.scrollHeight;
  if (isMobile()) root.scrollLeft = root.scrollWidth;
  return root;
}

interface PasswordOptions {
  placeholder?: string; showLabel?: string; hideLabel?: string;
}

export function createAccessPasswordInput(options: PasswordOptions = {}) {
  const { placeholder = '', showLabel = i18n.ui.showPassword, hideLabel = i18n.ui.hidePassword } = options;
  const wrap = el('div', 'ui-input-wrap');
  const input = createInput();
  input.classList.add('ui-access-input');
  input.type = 'password';
  input.placeholder = placeholder;
  let visible = false;
  const toggle = createIconButton('eye', {
    label: showLabel,
    onClick() {
      visible = !visible;
      input.type = visible ? 'text' : 'password';
      toggle.replaceChildren(iconEl(visible ? 'eyeOff' : 'eye'));
      toggle.title = toggle.ariaLabel = visible ? hideLabel : showLabel;
    },
  });
  toggle.classList.add('ui-input-action');
  wrap.append(input, toggle);
  return { root: wrap, input };
}

export function createSearchInput(config?: {placeholder?: string; label?: string; value?: string; onChange?: (value: string) => void}) {
  const { placeholder = i18n.settings.search, label, value = '', onChange } = config ?? {};
  const wrap = el('div', 'ui-search');
  const icon = iconEl('search', 'ui-search-icon');
  const input = createInput();
  input.type = 'search';
  input.placeholder = placeholder;
  input.value = value;
  if (label) input.ariaLabel = label;
  const clear = createIconButton('close', {
    label: i18n.ui.clear,
    onClick() {
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.focus();
    },
  });
  clear.classList.add('ui-search-clear');
  clear.hidden = !value;
  wrap.append(icon, input, clear);
  input.oninput = () => {
    clear.hidden = !input.value;
    onChange?.(input.value);
  };
  return { root: wrap, input };
}

export function createSelectionCheckbox({ label, caption, onChange }: {
  label: string; caption?: string; onChange(checked: boolean): void;
}) {
  const input = createCheckbox({ label, onChange });
  const root = caption ? el('label', 'ui-selection-control') : input;
  if (caption) root.append(input, el('span', '', caption));
  return {
    root,
    get checked() { return input.checked; },
    set checked(value: boolean) { input.checked = value; },
    update({ disabled, checked, indeterminate }: {disabled: boolean; checked: boolean; indeterminate: boolean}) {
      input.disabled = disabled;
      input.checked = checked;
      input.indeterminate = indeterminate;
    },
  };
}

export function createQuoteBar(text: string) {
  const root = el('div', 'ui-alert-bar');
  root.append(iconEl('quote'), typeElement('span', 'secondary', 'ui-alert-bar-text', text));
  return root;
}

export function createRowList() {
  return el('div', 'ui-list');
}

export function pickImage(onSelect: (file: File) => void) {
  const picker = el('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.onchange = () => { if (picker.files?.[0]) onSelect(picker.files[0]); };
  picker.click();
}

function isMobile() {
  return document.documentElement.hasAttribute('data-mobile');
}
let activeMenu: {menu: HTMLElement; trigger: HTMLElement; reposition: (() => void) | null; onKeyDown(event: KeyboardEvent): void} | null = null;
export function closeMenu({ restoreFocus = false } = {}) {
  if (!activeMenu) return;
  const { menu, trigger } = activeMenu;
  activeMenu = null;
  menu.remove();
  trigger.removeAttribute('aria-controls');
  trigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

let menuEventsBound = false;
function bindMenuEvents() {
  if (menuEventsBound) return;
  menuEventsBound = true;
  document.addEventListener('pointerdown', event => {
    if (!activeMenu) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!activeMenu.menu.contains(target) && !activeMenu.trigger.contains(target)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (!activeMenu || event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      closeMenu({ restoreFocus: true });
    } else if (activeMenu.onKeyDown) {
      activeMenu.onKeyDown(event);
    }
  });
  window.addEventListener('resize', () => {
    if (activeMenu?.reposition) activeMenu.reposition();
    else if (activeMenu) closeMenu();
  });
  for (const event of ['resize', 'scroll']) {
    window.visualViewport?.addEventListener(event, () => activeMenu?.reposition?.());
  }
  document.addEventListener('scroll', event => {
    if (!activeMenu) return;
    if (event.target instanceof Node && activeMenu.menu.contains(event.target)) return;
    if (activeMenu.reposition) {
      if (event.target === document) return activeMenu.reposition();
      if (!(event.target instanceof Node) || !event.target.contains(activeMenu.trigger)) return;
    }
    closeMenu();
  }, true);
}

let menuSequence = 0;
export function openPopoverMenu<T extends MenuItem>(config: {
  trigger: HTMLElement; items: T[]; value?: string; above?: boolean; onSelect(item: T): void;
}) {
  const mobile = isMobile();
  bindMenuEvents();
  const { trigger, items, value, above = false, onSelect } = config;
  if (activeMenu?.trigger === trigger) { closeMenu(); return; }
  closeMenu();
  const menu = el('div', 'ui-menu');
  const commands = trigger.getAttribute('aria-haspopup') === 'menu';
  const optionBtns: HTMLButtonElement[] = [];
  let activeIndex = -1;

  const listEl = el('div', 'ui-menu-list');
  listEl.id = `popup-${++menuSequence}`;
  listEl.setAttribute('role', commands ? 'menu' : 'listbox');
  listEl.ariaLabel = trigger.ariaLabel || trigger.title || trigger.textContent;
  trigger.setAttribute('aria-controls', listEl.id);

  function revealOption() {
    const option = optionBtns[activeIndex];
    if (!mobile) return option.scrollIntoView({ block: 'nearest' });
    const row = option.getBoundingClientRect();
    const list = listEl.getBoundingClientRect();
    if (row.top < list.top) listEl.scrollTop += row.top - list.top;
    else if (row.bottom > list.bottom) listEl.scrollTop += row.bottom - list.bottom;
  }
  function setActive(index: number, keyboard = true) {
    if (!optionBtns.length) { activeIndex = -1; return; }
    activeIndex = ((index % optionBtns.length) + optionBtns.length) % optionBtns.length;
    optionBtns.forEach((b, i) => b.dataset.active = i === activeIndex ? 'true' : 'false');
    const target = optionBtns[activeIndex];
    if (keyboard) target.focus({ preventScroll: true });
    revealOption();
  }

  let pending = false;
  function schedulePosition() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (activeMenu?.menu === menu) positionMenu();
    });
  }
  function positionMenu() {
    const rect = trigger.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const gap = rem * 0.3125;
    const margin = rem * 0.5;
    const viewport = window.visualViewport;
    const start = (viewport?.offsetLeft ?? 0) + margin;
    const available = Math.max(0, (viewport?.width ?? window.innerWidth) - 2 * margin);
    menu.style.width = `${Math.min(available, contentWidth)}px`;
    const width = menu.getBoundingClientRect().width;
    const centered = rect.left + (rect.width - width) / 2;
    menu.style.left = `${Math.max(start, Math.min(centered, start + available - width))}px`;

    if (mobile) {
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? window.innerHeight;
      const up = rect.top - gap - top - margin;
      const down = top + height - margin - rect.bottom - gap;
      const space = Math.min(Math.max(up, down, 0), height * 0.55);
      menu.style.maxHeight = `${space}px`;
      const placedHeight = menu.getBoundingClientRect().height;
      const placeUp = above ? up >= placedHeight : down < placedHeight;
      menu.style.top = `${placeUp ? rect.top - gap - placedHeight : rect.bottom + gap}px`;
      return;
    }
    const h = menu.offsetHeight;
    const fitsAbove = rect.top - gap - h >= margin;
    const fitsBelow = rect.bottom + gap + h <= window.innerHeight - margin;
    const placeUp = above ? (fitsAbove || !fitsBelow) : (!fitsBelow && fitsAbove);
    const top = placeUp ? Math.max(margin, rect.top - gap - h) : Math.min(window.innerHeight - margin - h, rect.bottom + gap);
    menu.style.top = `${top}px`;
  }

  for (const item of items) {
    const btn = el('button', `ui-menu-item ui-option ${typeClass('body')}`);
    btn.type = 'button';
    btn.tabIndex = -1;
    btn.setAttribute('role', commands ? 'menuitem' : 'option');
    const isSelected = item.value === value;
    if (!commands) btn.setAttribute('aria-selected', String(isSelected));
    if (item.icon) btn.append(iconEl(item.icon, 'ui-menu-icon'));
    btn.append(el('span', 'ui-menu-label', item.label));
    btn.title = item.label;
    const idx = optionBtns.length;
    btn.onmouseenter = () => setActive(idx, false);
    btn.onclick = () => {
      if (activeMenu?.menu !== menu) return;
      closeMenu({ restoreFocus: true });
      onSelect(item);
    };
    optionBtns.push(btn);
    if (isSelected) activeIndex = idx;
    listEl.append(btn);
  }
  menu.append(listEl);
  document.body.append(menu);
  const contentWidth = menu.getBoundingClientRect().width;
  positionMenu();

  if (activeIndex >= 0) revealOption();
  optionBtns[Math.max(0, activeIndex)]?.focus({ preventScroll: true });

  trigger.setAttribute('aria-expanded', 'true');
  activeMenu = {
    menu,
    trigger,
    reposition: mobile ? schedulePosition : null,
    onKeyDown(event) {
      if (!optionBtns.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(activeIndex <= 0 ? optionBtns.length - 1 : activeIndex - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActive(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setActive(optionBtns.length - 1);
      } else if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        optionBtns[activeIndex].click();
      }
    },
  };
}

export function createSelect<V extends string>(config: ChoiceOptions<V>) {
  const { options, value, label = '', onChange } = config;
  let current = value;
  const trigger = el('button', `ui-select-trigger ${typeClass('body')}`);
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  if (label) trigger.ariaLabel = label;
  const text = el('span', 'ui-select-label');
  const caret = iconEl('chevronDown', 'ui-select-caret');
  trigger.append(text, caret);
  function sync() {
    const hit = options.find(opt => opt.value === current);
    text.textContent = hit?.label ?? '';
  }
  sync();
  trigger.onclick = () => {
    openPopoverMenu({
      trigger,
      items: options,
      value: current,
      onSelect(item) {
        current = item.value;
        sync();
        onChange?.(current);
        trigger.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
  };
  return { root: trigger };
}

export function createFormSection(title: string, config?: {subtitle?: string; actions?: Buttons}) {
  const { subtitle = '', actions = null } = config ?? {};
  const sec = el('div', 'ui-section');
  const heading = typeElement('h4', 'subtitle', 'ui-section-title', title);
  if (actions) {
    const head = el('div', 'ui-section-head');
    head.append(heading);
    const actWrap = el('div', 'ui-section-actions');
    if (Array.isArray(actions)) actWrap.append(...actions.filter(item => !!item));
    else actWrap.append(actions);
    head.append(actWrap);
    sec.append(head);
  } else {
    sec.append(heading);
  }
  if (subtitle) sec.append(typeElement('p', 'secondary', 'ui-section-sub', subtitle));
  return sec;
}

export function createActionRow(content: HTMLElement, action: HTMLElement) {
  const row = el('div', 'ui-row ui-row-actions-inline');
  row.append(content, action);
  return row;
}

export function createSettingRow(label: string, control: HTMLElement | HTMLElement[], config?: { description?: string }) {
  const row = el('div', 'ui-row');
  const textWrap = el('div', 'ui-row-text');
  textWrap.append(typeElement('span', 'label', 'ui-row-label', label));
  if (config?.description) textWrap.append(typeElement('span', 'secondary', 'ui-row-desc', config.description));
  row.append(textWrap);
  const right = el('div', 'ui-row-control');
  if (Array.isArray(control)) right.append(...control);
  else right.append(control);
  const field = right.querySelector('input, textarea, .ui-select-trigger, .ui-segmented');
  if (field && !field.hasAttribute('aria-label') && !field.hasAttribute('aria-labelledby')) {
    field.setAttribute('aria-label', label);
  }
  row.append(right);
  return row;
}

export function createActionBar(config?: {left?: Buttons | null; right?: Buttons; wrap?: boolean; flush?: boolean}) {
  const { left = [], right = [], wrap = false } = config ?? {};
  const leftItems = Array.isArray(left) ? left.filter(item => !!item) : [left].filter(item => !!item);
  const rightItems = Array.isArray(right) ? right.filter(item => !!item) : [right].filter(item => !!item);
  const bar = el('div', leftItems.length ? 'ui-actions split' : 'ui-actions');
  bar.classList.toggle('ui-actions-wrap', wrap);
  bar.classList.toggle('ui-actions-flush', !!config?.flush);
  if (leftItems.length) {
    const leftGroup = el('div', 'ui-actions-group');
    leftGroup.append(...leftItems);
    bar.append(leftGroup);
  }
  if (rightItems.length) {
    const rightGroup = el('div', 'ui-actions-group');
    rightGroup.append(...rightItems);
    bar.append(rightGroup);
  }
  return bar;
}

export function setSubmitting(body: HTMLElement, busy: boolean) {
  const page = body.parentElement!;
  page.toggleAttribute('data-submitting', busy);
  page.inert = busy;
}

export function setFormActions(body: HTMLElement, config: FormActions) {
  const { submit, secondary, isDirty } = config;
  const bar = createActionBar({ right: [secondary, submit] });
  bar.classList.add('ui-form-actions');
  body.after(bar);
  function sync() { submit.disabled = !isDirty(); }
  body.oninput = body.onchange = body.onclick = sync;
  sync();
  return sync;
}

function renderPane(body: HTMLElement, render: () => void, preserveScroll = true) {
  const top = preserveScroll ? body.scrollTop : 0;
  body.oninput = body.onchange = body.onclick = null;
  body.parentElement!.querySelector(':scope > .ui-form-actions')?.remove();
  body.replaceChildren();
  render();
  body.scrollTop = top;
}

function buildSplitPane({ renderContent, onLeave, compact }: Navigation) {
  let activeId: string | null = null;
  const body = el('div', 'ui-modal-body');
  const rail = el('div', 'ui-settings-home');
  const main = el('div', 'ui-modal-main');
  const content = el('div', 'ui-settings-content');
  main.append(content);
  body.append(rail, main);

  function layout() {
    rail.hidden = compact.matches && !!activeId;
    main.hidden = !activeId;
  }
  function select(id: string | null) {
    if (activeId !== id) onLeave();
    activeId = id;
    layout();
    renderPane(content, () => { if (id) renderContent(content, id); }, false);
  }
  function refresh() {
    const id = activeId;
    if (id) renderPane(content, () => renderContent(content, id));
  }
  return { root: body, rail, layout, select, refresh, getActive: () => activeId };
}

function trapModalTab(event: KeyboardEvent, modal: HTMLElement) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing) return;
  const controls = [...modal.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]')]
    .filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]')
      && node.checkVisibility({ visibilityProperty: true }));
  const first = controls[0];
  const last = controls.at(-1);
  const current = document.activeElement;
  if (!(current instanceof HTMLElement) || !controls.includes(current) || current === (event.shiftKey ? first : last)) {
    event.preventDefault();
    ((event.shiftKey ? last : first) || modal).focus();
  }
}

function isTopOverlay(backdrop: HTMLElement) {
  return !document.querySelector('dialog[open]') && [...document.querySelectorAll('.ui-backdrop')].at(-1) === backdrop;
}

export function hasOpenModal() {
  return !!document.querySelector('.ui-backdrop, dialog[open]');
}

export function hasOpenLayer() {
  return !!activeMenu || hasOpenModal();
}

function createOverlay(dialog: HTMLElement, requestClose: () => void, options: {
  background?: HTMLElement; settings?: boolean; onEscape?: () => void;
} = {}) {
  const { background, settings = false, onEscape = requestClose } = options;
  const backdrop = el('div', 'ui-backdrop');
  if (settings) backdrop.classList.add('ui-settings');
  let previousFocus: HTMLElement | null = null;
  let wasInert = false;
  backdrop.append(dialog);
  backdrop.onpointerdown = event => {
    if (event.target !== backdrop) return;
    event.preventDefault();
    requestClose();
  };

  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || !isTopOverlay(backdrop)) return;
    if (event.key === 'Tab') {
      closeMenu({ restoreFocus: true });
      trapModalTab(event, dialog);
    }
    if (event.key === 'Escape' && !activeMenu) {
      event.preventDefault();
      onEscape();
    }
  }

  function open(focus: HTMLElement = dialog) {
    if (backdrop.isConnected) return;
    closeMenu({ restoreFocus: true });
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (background) {
      wasInert = background.inert;
      background.inert = true;
    }
    document.body.append(backdrop);
    document.body.addEventListener('keydown', onKey);
    focus.focus({ preventScroll: true });
  }

  function close() {
    if (!backdrop.isConnected) return;
    closeMenu();
    document.body.removeEventListener('keydown', onKey);
    backdrop.remove();
    if (background) background.inert = wasInert;
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }
  return { open, close, isOpen: () => backdrop.isConnected };
}

function modalHeading(title: string, requestClose: () => void) {
  const titleEl = typeElement('h3', 'subtitle', 'ui-topbar-title', title);
  const close = createIconButton('close', { label: i18n.ui.closeTitle(title), onClick: requestClose });
  const head = createTopbar([titleEl], [close]);
  head.classList.add('ui-modal-head');
  return { head, close };
}

export function openModal({ title, background, canClose, render }: {
  title: string; background: HTMLElement; canClose(): Promise<boolean>;
  render(body: HTMLElement, close: () => void, cancel: HTMLButtonElement): void;
}) {
  const dialog = el('div', 'ui-modal');
  dialog.tabIndex = -1;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.ariaLabel = title;
  let checking = false;
  async function requestClose() {
    if (checking) return;
    checking = true;
    try { if (await canClose()) overlay.close(); }
    finally { checking = false; }
  }
  const overlay = createOverlay(dialog, requestClose, { background });
  const { head, close } = modalHeading(title, requestClose);
  const body = el('div', 'ui-modal-subpage-body');
  dialog.append(head, body);
  overlay.open(close);
  render(body, overlay.close, createButton(i18n.chat.cancel, { onClick: requestClose }));
}

export function createNavigationModal(config: Navigation) {
  const { title, categories, background, compact, confirmDiscard, mountNavigation } = config;
  const modal = el('div', 'ui-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.tabIndex = -1;
  const header = el('header', 'ui-settings-header');
  const rootPane = buildSplitPane(config);
  let nav: SettingsNavigationView | undefined;
  let homeTrigger: HTMLElement | undefined;
  const stack: (Pick<Page, 'title' | 'beforeLeave' | 'onBack' | 'isDirty' | 'refreshParent' | 'onEscape'> & {el: HTMLElement; trigger: HTMLElement | null; setting?: string})[] = [];
  const overlay = createOverlay(modal, requestClose, {
    background, settings: true,
    onEscape() { if (!stack.at(-1)?.onEscape?.()) void goBack(); },
  });
  async function requestClose() {
    if (!await canLeave()) return;
    navigation++;
    compact.removeEventListener('change', layout);
    clearSubpages();
    nav?.dispose();
    nav = undefined;
    homeTrigger = undefined;
    rootPane.rail.scrollTop = 0;
    rootPane.select(null);
    overlay.close();
  }

  // Resize in place: never remount an open form or lose its navigation history.
  function layout() {
    if (!compact.matches && !rootPane.getActive()) rootPane.select(categories[0].id);
    else rootPane.layout();
    syncHeader();
  }
  function syncHeader() {
    const top = stack.at(-1);
    const category = categories.find(cat => cat.id === rootPane.getActive());
    const currentTitle = top?.title || category?.label || title;
    modal.setAttribute('aria-label', currentTitle);
    nav?.update(currentTitle, !!top || (compact.matches && !!category), category?.id);
  }

  // A route name can be revisited. Only the originating visit may continue navigation.
  let navigation = 0;
  function captureNavigation() {
    const visit = navigation;
    return () => overlay.isOpen() && visit === navigation;
  }

  function syncBodies() {
    navigation++;
    rootPane.root.hidden = stack.length > 0;
    stack.forEach((entry, index) => {
      entry.el.hidden = index !== stack.length - 1;
    });
  }

  function focusTarget(target: HTMLElement) {
    const controls = 'input:enabled:not([type=hidden]), textarea:enabled, button:enabled:not([tabindex="-1"]), [role=button]:not([aria-disabled=true]), [role=radio][tabindex="0"], [role=switch]';
    const focus = target.matches(controls) ? target : target.querySelector<HTMLElement>(controls) ?? target;
    if (!focus.matches(controls)) focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', container: 'nearest' });
  }

  function pushSubpage(config: Page): PageContext {
    const { title, onBack, isDirty, refreshParent = true, onEscape, scroll = true } = config;
    const wrap = el('div', 'ui-modal-subpage');
    const body = el('div', 'ui-modal-subpage-body');
    body.toggleAttribute('data-fixed', !scroll);
    wrap.append(body);
    const focused = document.activeElement;
    const setting = focused?.closest<HTMLElement>('[data-setting-key]')?.dataset.settingKey;
    const entry = { setting, el: wrap, title, beforeLeave: config.beforeLeave, onBack, isDirty, refreshParent, onEscape,
      trigger: focused instanceof HTMLElement && modal.contains(focused) ? focused : null };
    const ctx: PageContext = {
      back: () => stack.at(-1) === entry ? popSubpage({ force: true }) : Promise.resolve(false),
    };
    config.render(body, ctx);

    stack.push(entry);
    modal.append(wrap);
    syncBodies();
    syncHeader();
    modal.focus({ preventScroll: true });
    return ctx;
  }

  let leaving = false;
  async function canLeave(topOnly = false) {
    if (modal.querySelector('[data-submitting]') || leaving) return false;
    const top = stack.at(-1);
    if (document.activeElement instanceof HTMLInputElement && modal.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    if (top?.beforeLeave) {
      leaving = true;
      try { if (!await top.beforeLeave() || stack.at(-1) !== top) return false; }
      finally { leaving = false; }
    }
    const dirty = topOnly ? top?.isDirty?.() : stack.some(page => page.isDirty?.());
    if (!dirty) return true;
    leaving = true;
    try {
      return Boolean(await confirmDiscard?.()) && top === stack.at(-1);
    } finally {
      leaving = false;
    }
  }

  async function popSubpage({ force = false } = {}) {
    if (!stack.length || leaving) return false;
    const top = stack[stack.length - 1];
    if (!force && (!await canLeave(true) || stack.at(-1) !== top)) return false;
    const popped = stack.pop()!;
    popped.el.remove();
    popped.onBack?.();
    syncBodies();
    syncHeader();
    if (!stack.length && popped.refreshParent) rootPane.refresh();
    if (popped.trigger?.isConnected) popped.trigger.focus({ preventScroll: true });
    else if (popped.setting) reveal(popped.setting);
    else modal.focus({ preventScroll: true });
    return true;
  }

  function clearSubpages() {
    if (!stack.length) return;
    while (stack.length) {
      const popped = stack.pop()!;
      popped.el.remove();
      popped.onBack?.();
    }
    syncBodies();
    syncHeader();
  }

  async function select(id: string | null) {
    if (!stack.length && id === rootPane.getActive()) return true;
    if (!await canLeave()) return false;
    if (id && !rootPane.getActive()) {
      const target = document.activeElement;
      homeTrigger = target instanceof HTMLElement && rootPane.rail.contains(target) && target.matches('[role=button]')
        ? target : undefined;
    }
    navigation++;
    clearSubpages();
    rootPane.select(id);
    syncHeader();
    if (compact.matches || !rootPane.rail.contains(document.activeElement)) {
      const focus = !id && homeTrigger?.isConnected ? homeTrigger : modal;
      focus.focus({ preventScroll: true });
    }
    return true;
  }

  function goBack() {
    if (stack.length) return popSubpage();
    if (compact.matches && rootPane.getActive()) return select(null);
    return requestClose();
  }

  function reveal(key: string) {
    const page = stack.at(-1)?.el ?? rootPane.root;
    const target = page.querySelector<HTMLElement>(`[data-setting-key="${CSS.escape(key)}"]`);
    if (target) focusTarget(target);
  }

  modal.append(header, rootPane.root);
  syncHeader();

  return {
    open() {
      if (overlay.isOpen()) return;
      overlay.open();
      nav = mountNavigation({
        header, home: rootPane.rail, categories, back: goBack, close: requestClose,
        async select(id, query) {
          if (await select(id) && query) categories.find(cat => cat.id === id)?.onSearch?.(query);
        },
      });
      compact.addEventListener('change', layout);
      layout();
    },
    isOpen: overlay.isOpen, requestClose, reveal, select, pushSubpage, captureNavigation,
    refresh: rootPane.refresh, getActive: rootPane.getActive,
  };
}

export function openConfirmDialog({ title, description, content, action, tone, onConfirm, failure, onCancel }: ConfirmOptions) {
  const dialog = el('div', 'ui-dialog');
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.ariaLabel = title;
  dialog.append(typeElement('h3', 'subtitle', '', title));
  if (description) {
    dialog.ariaDescription = description;
    dialog.append(typeElement('p', 'secondary', 'ui-dialog-desc', description));
  }
  const status = createStatus('', true);
  let busy = false;
  function dismiss() {
    if (busy) return;
    overlay.close();
    onCancel?.();
  }
  const overlay = createOverlay(dialog, dismiss);
  const actions = el('div', 'ui-dialog-actions');
  const cancel = createButton(i18n.chat.cancel, { variant: 'plain', onClick: dismiss });
  const confirm = createButton(action, { variant: tone, async onClick() {
    if (busy) return;
    busy = cancel.disabled = true;
    status.textContent = '';
    confirm.setLoading(true);
    try {
      await onConfirm();
      overlay.close();
    } catch {
      status.textContent = failure ?? i18n.errors.unexpected;
      busy = cancel.disabled = false;
      confirm.setLoading(false);
      cancel.focus();
    }
  } });
  actions.append(cancel, confirm);
  if (content) dialog.append(content);
  dialog.append(status, actions);
  overlay.open(tone === 'primary' ? confirm : cancel);
}

export function createEmptyState(config?: {title?: string; subtitle?: string; icon?: string}) {
  const { icon, title = '', subtitle = '' } = config ?? {};
  const wrap = el('div', 'ui-empty');
  if (icon) wrap.append(iconEl(icon, 'ui-empty-icon'));
  if (title) wrap.append(typeElement('div', 'subtitle', '', title));
  if (subtitle) wrap.append(typeElement('div', 'secondary', '', subtitle));
  return wrap;
}

export function createSearchItem(config: SearchItem & { current?: boolean; onClick?: () => void }) {
  const { icon, title, detail, meta, current, onClick } = config;
  const btn = el('button', 'ui-search-item ui-option');
  btn.type = 'button';
  if (icon) btn.append(iconEl(icon, 'ui-search-item-icon'));
  const copy = el('span', 'ui-search-item-copy');
  copy.append(typeElement('span', 'body', 'ui-search-item-title', title));
  if (detail) copy.append(typeElement('span', 'caption', 'ui-search-item-detail', detail));
  btn.append(copy);
  if (meta) btn.append(typeElement('span', 'caption', 'ui-search-item-meta', meta));
  if (current) {
    btn.disabled = true;
    btn.setAttribute('aria-current', 'true');
    btn.append(iconEl('check', 'ui-search-item-icon ui-success-icon'));
  }
  if (onClick) btn.onclick = onClick;
  return btn;
}

export function createSearchHighlighter(query: string) {
  const terms = query.split(/\s+/).filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return () => null;
  const match = new RegExp(`(${terms.join('|')})`, 'gi');
  return (line: Element, trimPrefix = false) => {
    const parts = line.textContent.split(match);
    if (parts.length === 1) return null;
    if (trimPrefix && parts[0].length > 8) parts[0] = i18n.search.ellipsis + parts[0].slice(-8);
    line.replaceChildren(...parts.map((text, i) => i % 2 ? el('mark', '', text) : text));
    return line.querySelector('mark');
  };
}

let searchListId = 0;

function createGlobalSearchModal<T extends SearchItem>(config: SearchOptions<T>) {
  const mobile = isMobile();
  const {
    title = i18n.search.global,
    placeholder = i18n.search.globalPlaceholder,
    initialQuery = '',
    search,
    onSelect,
    onClose,
  } = config;
  const modal = el('div', 'ui-search-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', title);

  const fieldWrap = el('div', 'ui-search-modal-field');
  const footer = typeElement('div', 'caption', 'ui-search-footer');
  const count = el('span');
  const hints = el('span', 'ui-search-hints');
  const key = (name: string) => el('kbd', typeClass('keyboard'), name);
  hints.append(key(i18n.ui.up), key(i18n.ui.down), i18n.history.select, key(i18n.ui.enter), i18n.ui.open);
  footer.append(count, hints);
  footer.hidden = true;
  const resultsWrap = el('div', 'ui-search-results');
  resultsWrap.setAttribute('role', 'listbox');
  resultsWrap.setAttribute('aria-label', title);
  resultsWrap.hidden = true;

  let options: HTMLButtonElement[] = [];
  let activeIndex = -1;

  function setActive(index: number, { scroll = true } = {}) {
    if (!options.length) {
      activeIndex = -1;
      return;
    }
    activeIndex = ((index % options.length) + options.length) % options.length;
    options.forEach((btn, i) => btn.setAttribute('aria-selected', String(i === activeIndex)));
    searchField.input.setAttribute('aria-activedescendant', options[activeIndex].id);
    if (!scroll) return;
    if (activeIndex === 0) {
      resultsWrap.scrollTop = 0;
      return;
    }
    const item = options[activeIndex];
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < resultsWrap.scrollTop) resultsWrap.scrollTop = top;
    else if (bottom > resultsWrap.scrollTop + resultsWrap.clientHeight) {
      resultsWrap.scrollTop = bottom - resultsWrap.clientHeight;
    }
  }

  // A refresh of one source must not replace another source's pending entry
  // (e.g. a setting that is still opening), selection or scroll position.
  let previousQuery: string | undefined;
  let retained = new Map<object, HTMLButtonElement>();
  let nextId = 0;
  function renderResults(rawQuery: string) {
    const q = rawQuery.trim();
    const sameQuery = previousQuery === q;
    previousQuery = q;
    const active = sameQuery ? options[activeIndex] : undefined;
    const focused = resultsWrap.querySelector<HTMLButtonElement>('button:focus');
    const top = sameQuery ? resultsWrap.scrollTop : 0;
    const anchor = active?.offsetTop;
    const previous = retained;
    retained = new Map();
    options = [];
    activeIndex = -1;
    footer.hidden = true;
    searchField.input.setAttribute('aria-expanded', String(mobile || !!q));
    searchField.input.removeAttribute('aria-activedescendant');
    const groups = search(q).filter(g => g.items.length || g.loading || g.failure);
    resultsWrap.hidden = !q && !mobile;
    fieldWrap.classList.toggle('has-results', !resultsWrap.hidden);
    if (resultsWrap.hidden || !groups.length) {
      resultsWrap.replaceChildren();
      if (focused) searchField.input.focus();
      if (!resultsWrap.hidden) resultsWrap.append(createEmptyState({ title: i18n.history.noResults }));
      return;
    }

    function option(btn: HTMLButtonElement, select: () => void) {
      btn.id ||= `${resultsWrap.id}-${++nextId}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');
      const index = options.length;
      if (!mobile) btn.onmousemove = () => { if (index !== activeIndex) setActive(index, { scroll: false }); };
      btn.onpointerdown = e => e.preventDefault();
      btn.onclick = select;
      options.push(btn);
    }
    const highlight = createSearchHighlighter(q);
    const fragment = document.createDocumentFragment();
    let total = 0;
    let firstResult = -1;
    for (const group of groups) {
      const sec = el('div', 'ui-search-group');
      sec.setAttribute('role', 'group');
      sec.setAttribute('aria-label', group.label);
      sec.append(typeElement('div', 'secondary', 'ui-search-group-title', group.label));
      if (group.items.length && firstResult < 0) firstResult = options.length;
      total += group.items.length;
      for (const item of group.items) {
        const saved = sameQuery && item.identity ? previous.get(item.identity) : undefined;
        const btn = saved ?? createSearchItem({ ...item, icon: item.icon || group.icon });
        if (item.identity) retained.set(item.identity, btn);
        if (!saved && q) {
          for (const line of btn.querySelectorAll('.ui-search-item-copy > span')) {
            if (highlight(line, mobile)) break;
          }
        }
        option(btn, () => {
          const select = () => onSelect?.(item);
          if (!config.prepare?.(item, btn, select)) select();
        });
        sec.append(btn);
      }
      if (group.loading) sec.append(createSkeleton('search'));
      if (group.failure) {
        const retry = createSearchItem({ title: group.failure.label, meta: i18n.chat.retry, icon: 'alertCircle' });
        retry.classList.add('ui-retry');
        retry.querySelector('.ui-icon')?.classList.add('ui-entry-error');
        option(retry, group.failure.retry);
        sec.append(retry);
      }
      fragment.append(sec);
    }
    resultsWrap.replaceChildren(fragment);
    if (focused) {
      (options.includes(focused) ? focused : searchField.input).focus({ preventScroll: true });
    }
    resultsWrap.scrollTop = active?.isConnected && anchor !== undefined ? top + active.offsetTop - anchor : top;
    count.textContent = i18n.ui.results(title, total);
    footer.hidden = mobile || !total;
    if (active && options.includes(active)) setActive(options.indexOf(active), { scroll: false });
    else if (!mobile) setActive(Math.max(0, firstResult), { scroll: false });
  }

  const searchField = config.mountField(fieldWrap, title, placeholder, initialQuery, renderResults, () => onClose?.());
  resultsWrap.id = `search-results-${++searchListId}`;
  if (mobile) searchField.input.enterKeyHint = 'search';
  searchField.input.ariaLabel = title;
  searchField.input.setAttribute('aria-controls', resultsWrap.id);
  searchField.input.setAttribute('aria-expanded', 'false');
  searchField.input.setAttribute('role', 'combobox');
  searchField.input.setAttribute('aria-autocomplete', 'list');
  searchField.input.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (mobile && event.key === 'Enter' && activeIndex < 0) {
      event.preventDefault();
      searchField.input.blur();
    } else if (options.length && event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
    } else if (options.length && event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (options.length && event.key === 'Enter') {
      event.preventDefault();
      (options[activeIndex] || options[0]).click();
    }
  });

  modal.append(fieldWrap, resultsWrap, footer);
  if (initialQuery || mobile) renderResults(initialQuery);

  return {
    root: modal,
    input: searchField.input,
    dispose: searchField.dispose,
    refresh: () => renderResults(searchField.input.value),
  };
}

export function openGlobalSearchDialog<T extends SearchItem>(config: SearchOptions<T>) {
  const dialog = createGlobalSearchModal({
    ...config,
    onSelect(item) {
      close();
      config.onSelect?.(item);
    },
    onClose: close,
  });
  const overlay = createOverlay(dialog.root, close);
  function close() {
    overlay.close();
    dialog.dispose();
    config.onClose?.();
  }
  overlay.open(dialog.input);
  dialog.input.select();
  return dialog.refresh;
}

let toastHost: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastRemoveTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(message: string, tone: 'success' | 'error' | 'info' = 'info') {
  announce(message, tone === 'error');
  if (!toastHost) {
    toastHost = el('div', 'ui-toast-host');
    document.body.append(toastHost);
  }
  clearTimeout(toastTimer);
  clearTimeout(toastRemoveTimer);
  toastHost.replaceChildren();

  const icon = tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'info';
  const toast = el('div', `ui-toast ${typeClass('body')}`);
  toast.dataset.tone = tone;
  toast.append(iconEl(icon), el('span', '', message));

  function dismiss() {
    clearTimeout(toastTimer);
    toast.dataset.visible = 'false';
    toastRemoveTimer = setTimeout(() => toast.remove(), 200);
  }
  toast.onclick = dismiss;
  toastHost.append(toast);
  requestAnimationFrame(() => { toast.dataset.visible = 'true'; });
  toastTimer = setTimeout(dismiss, 2800);
}
