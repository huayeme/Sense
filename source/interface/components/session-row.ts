import { typeClass, typeElement } from '../atoms/typography.ts';
import { i18n } from '../i18n/index.ts';
import { closeMenu, createIconButton, createInput, createSpinner, el, iconEl, showToast } from './index.ts';

export function setSessionTitle(node: HTMLElement, text = '') {
  node.title = text;
  const base = text.replace(i18n.chat.branchSuffix, '');
  if (base === text) {
    node.textContent = text;
    return;
  }
  const line = el('span', `ui-session-branch ${typeClass('numeric')}`);
  line.append(el('span', '', base), text.slice(base.length));
  node.replaceChildren(line);
}

interface SessionRowOptions {
  mode: 'sidebar' | 'select' | 'open';
  mobile?: boolean;
  onOpen?: () => void;
  onOpenIntent?: (event: PointerEvent) => void;
  onMenu?: (trigger: HTMLButtonElement) => void;
  onRename?: (text: string) => string | undefined | Promise<string>;
}

export function createSessionRow({ mode, mobile, onOpen, onOpenIntent, onMenu, onRename }: SessionRowOptions) {
  const root = el(mode === 'sidebar' ? 'div' : mode === 'select' ? 'label' : 'button', 'ui-session-row ui-option ui-action-row');
  root.toggleAttribute('data-sidebar', mode === 'sidebar');
  if (root instanceof HTMLButtonElement) root.type = 'button';
  const main = el('span', 'ui-session-main');
  const title = typeElement(mode === 'sidebar' ? 'button' : 'span', 'body', 'ui-session-title');
  if (title instanceof HTMLButtonElement) title.type = 'button';
  const time = typeElement('span', 'caption', 'ui-session-time');
  main.append(title, time);
  root.append(main);
  root.onclick = onOpen ?? null;

  const actions = el('span', 'ui-session-actions ui-row-actions');
  if (onOpenIntent) root.onpointerdown = event => {
    if (!(event.target instanceof Node) || !actions.contains(event.target)) onOpenIntent(event);
  };
  const more = createIconButton('moreHorizontal', {
    label: i18n.chat.more,
    popup: 'menu',
    onClick(event) {
      event.stopPropagation();
      onMenu?.(more);
    },
  });
  more.onkeydown = event => {
    if (event.key !== 'Escape' || more.ariaExpanded !== 'true') return;
    closeMenu();
    event.preventDefault();
    title.focus({ preventScroll: true });
  };
  if (onMenu) root.append(actions);
  let editing = false;

  function rename() {
    if (!onRename || editing) return;
    editing = true;
    const initial = title.title;
    const input = createInput();
    input.ariaLabel = i18n.chat.title;
    input.value = initial;
    input.onclick = event => event.stopPropagation();
    input.oninput = () => { input.ariaInvalid = null; };
    input.maxLength = 128;
    let returnFocus = false;
    input.onkeydown = event => {
      if (event.isComposing || input.readOnly) return;
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      event.preventDefault();
      if (event.key === 'Escape') input.value = initial;
      returnFocus = true;
      input.blur();
    };
    input.onblur = async () => {
      if (input.readOnly) return;
      const name = input.value.trim();
      if (name && name !== initial) {
        input.readOnly = true;
        input.ariaBusy = 'true';
        try { setSessionTitle(title, await onRename(name)); }
        catch {
          input.readOnly = false;
          input.ariaBusy = 'false';
          input.ariaInvalid = 'true';
          showToast(i18n.chat.renameFailed, 'error');
          if (returnFocus && input.isConnected) input.focus();
          returnFocus = false;
          return;
        }
      }
      editing = false;
      input.replaceWith(title);
      if (returnFocus && document.activeElement === document.body) title.focus({ preventScroll: true });
    };
    title.replaceWith(input);
    input.select();
  }

  function sync({ name, meta, active, busyLabel, unread, menuAvailable = true }: {
    name?: string; meta: string; active: boolean; busyLabel?: string; unread?: boolean; menuAvailable?: boolean;
  }) {
    if (mode !== 'select') {
      root.classList.toggle('active', active);
      if (mode === 'sidebar') title.classList.toggle(typeClass('selected'), active);
      const opener = mode === 'sidebar' ? title : root;
      opener.setAttribute('aria-current', String(active));
      if (mode === 'open') root.ariaLabel = name ?? null;
    }
    setSessionTitle(title, name);
    time.textContent = meta;
    if (!onMenu) return;
    if (busyLabel) {
      actions.replaceChildren(createSpinner(busyLabel));
      return;
    }
    if (!menuAvailable) {
      actions.replaceChildren();
      return;
    }
    const dot = unread ? el('span', 'ui-dot accent') : undefined;
    if (dot) {
      dot.setAttribute('role', 'img');
      dot.ariaLabel = i18n.chat.unread;
      if (mobile) {
        actions.replaceChildren(dot);
        return;
      }
    }
    more.replaceChildren(dot ?? iconEl('moreHorizontal'));
    more.title = more.ariaLabel = dot ? i18n.chat.unreadMore : i18n.chat.more;
    actions.replaceChildren(more);
  }
  return { root, rename, sync, select: (value: boolean) => root.classList.toggle('active', value) };
}
