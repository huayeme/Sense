import { i18n } from '../i18n/index.ts';
import { closeMenu, createIconButton, createInput, createSpinner, el, iconEl } from './index.ts';

export function setSessionTitle(node: HTMLElement, text = '') {
  node.title = text;
  const base = text.replace(i18n.chat.branchSuffix, '');
  if (base === text) {
    node.textContent = text;
    return;
  }
  const line = el('span', 'ui-session-branch');
  line.append(el('span', '', base), text.slice(base.length));
  node.replaceChildren(line);
}

interface SessionRowOptions {
  mode: 'sidebar' | 'select' | 'open';
  mobile?: boolean;
  onOpen?: () => void;
  onOpenIntent?: (event: PointerEvent) => void;
  onMenu?: (trigger: HTMLButtonElement) => void;
  onRename?: (text: string) => string | undefined;
}

export function createSessionRow({ mode, mobile, onOpen, onOpenIntent, onMenu, onRename }: SessionRowOptions) {
  const root = el(mode === 'sidebar' ? 'div' : mode === 'select' ? 'label' : 'button', 'ui-session-row ui-option ui-action-row');
  root.toggleAttribute('data-sidebar', mode === 'sidebar');
  if (root instanceof HTMLButtonElement) root.type = 'button';
  const main = el('span', 'ui-session-main');
  const title = el(mode === 'sidebar' ? 'button' : 'span', 'ui-session-title t-body');
  if (title instanceof HTMLButtonElement) title.type = 'button';
  const time = el('span', 't-meta');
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
    input.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') input.value = initial;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        input.blur();
        title.focus({ preventScroll: true });
      }
    };
    input.onblur = () => {
      editing = false;
      setSessionTitle(title, onRename(input.value));
      input.replaceWith(title);
    };
    title.replaceWith(input);
    input.select();
  }

  function sync({ name, meta, active, busyLabel, unread }: {
    name?: string; meta: string; active: boolean; busyLabel?: string; unread?: boolean;
  }) {
    if (mode !== 'select') {
      root.classList.toggle('active', active);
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
