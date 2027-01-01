import type { SidebarOptions } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { closeMenu, el, hasOpenLayer } from '../components/index.ts';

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

export function mountSidebar({ frame, side, pane, expand, collapse, collapseTarget, onClose, warmRecent }: SidebarOptions) {
  frame.classList.add('drawer-mode');
  expand.hidden = false;
  const shade = el('div', 'sense-side-shade');
  side.before(shade);
  side.id = 'sessionDrawer';
  side.ariaLabel = i18n.ui.sidebar;
  expand.setAttribute('aria-controls', side.id);
  function toggle(open: boolean) {
    if (expand.getAttribute('aria-expanded') === String(open)) return;
    closeMenu();
    if (!open && document.activeElement instanceof HTMLElement && side.contains(document.activeElement)) document.activeElement.blur();
    side.hidden = shade.hidden = !open;
    pane.inert = open;
    expand.setAttribute('aria-expanded', String(open));
    if (side.isConnected) (open ? collapseTarget?.() ?? collapse : expand).focus({ preventScroll: true });
  }
  function open() {
    if (!side.hidden) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    toggle(true);
    warmRecent();
  }
  function close() {
    if (side.hidden) return;
    toggle(false);
    onClose?.();
  }
  expand.onclick = open;
  collapse.onclick = shade.onclick = close;
  swipe(pane.querySelector<HTMLElement>('.sense-chat-body')!, 1, open);
  swipe(side, -1, close);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || side.hidden || event.isComposing || (event.target instanceof Element && event.target.matches('input,textarea'))) return;
    if (!hasOpenLayer() && !side.querySelector('[role="menu"]')) close();
  }, true);
  toggle(false);
  return { close, get open() { return !side.hidden; } };
}
