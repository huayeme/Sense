import { i18n } from './i18n/index.ts';
import { closeMenu, el, hasOpenLayer } from './components/index.ts';

function swipe(node: HTMLElement, direction: number, run: () => void) {
  let start: Touch | null;
  node.addEventListener('touchstart', event => {
    start = null;
    if (event.touches.length !== 1 || !(event.target instanceof Element) || event.target.closest('input, textarea, pre, .ui-attachments, [contenteditable]')) return;
    start = event.touches[0];
    if (direction === 1 && start?.clientX > 36) start = null;
  }, { passive: true });
  node.addEventListener('touchcancel', () => { start = null; });
  node.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = (end.clientX - start.clientX) * direction;
    if (dx > 55 && dx > 2 * Math.abs(end.clientY - start.clientY)) run();
    start = null;
  });
}

interface SidebarOptions {
  compact: MediaQueryList;
  frame: HTMLElement; side: HTMLElement; pane: HTMLElement;
  expand: HTMLButtonElement; collapseTarget(): HTMLButtonElement | null;
  onClose(): void; warmRecent(): void;
}

export function mountSidebar({ compact, frame, side, pane, expand, collapseTarget, onClose, warmRecent }: SidebarOptions) {
  const shade = el('div', 'sense-side-shade');
  frame.append(shade);
  side.id = 'sessionDrawer';
  side.ariaLabel = i18n.ui.sidebar;
  expand.setAttribute('aria-controls', side.id);
  let collapsed = false;
  let drawerOpen = false;

  function sync() {
    const narrow = compact.matches;
    const visible = narrow ? drawerOpen : !collapsed;
    frame.classList.toggle('drawer-mode', narrow);
    frame.classList.toggle('side-collapsed', !narrow && collapsed);
    shade.hidden = !drawerOpen;
    pane.inert = drawerOpen;
    side.hidden = narrow && !visible;
    side.inert = !visible;
    expand.hidden = !narrow && visible;
    expand.setAttribute('aria-expanded', String(visible));
  }
  function open() {
    if (!side.inert) return;
    closeMenu();
    if (compact.matches) drawerOpen = true;
    else collapsed = false;
    sync();
    warmRecent();
    collapseTarget()?.focus({ preventScroll: true });
  }
  function collapse() {
    if (side.inert) return;
    closeMenu();
    if (compact.matches) drawerOpen = false;
    else collapsed = true;
    sync();
    onClose();
    expand.focus({ preventScroll: true });
  }
  // Selecting a conversation dismisses an overlay, not a pinned sidebar.
  function close() { if (drawerOpen) collapse(); }
  compact.addEventListener('change', () => {
    drawerOpen = false;
    const focused = side.contains(document.activeElement);
    sync();
    if (side.inert) {
      onClose();
      if (focused) expand.focus({ preventScroll: true });
    }
  });
  expand.onclick = open;
  shade.onclick = close;
  swipe(pane.querySelector<HTMLElement>('.sense-chat-body')!, 1, () => { if (compact.matches) open(); });
  swipe(side, -1, close);
  document.addEventListener('keydown', event => {
    if (!drawerOpen || event.key !== 'Escape' || event.isComposing || event.defaultPrevented ||
        (event.target instanceof Element && event.target.matches('input,textarea'))) return;
    if (!hasOpenLayer() && !side.querySelector('[role="menu"]')) close();
  }, true);
  sync();
  return { close, collapse, get open() { return drawerOpen; }, get visible() { return !side.inert; } };
}
