import type { SidebarOptions } from '../index.ts';
import { closeMenu, el, hasOpenLayer } from '../components/index.ts';

export function mountSidebar({ compact, frame, side, pane, expand, collapse, warmRecent }: SidebarOptions) {
  let sideCollapsed = false;
  let compactOpen = false;
  collapse.onclick = () => {
    if (compact.matches) return closeCompactSide();
    sideCollapsed = true;
    syncSidebar();
  };
  expand.onclick = () => {
    if (compact.matches) compactOpen = true;
    else sideCollapsed = false;
    syncSidebar();
    warmRecent();
    collapse.focus({ preventScroll: true });
  };
  const compactShade = el('div', 'sense-side-shade');
  function closeCompactSide() {
    if (!compactOpen) return;
    compactOpen = false;
    closeMenu();
    syncSidebar();
    expand.focus({ preventScroll: true });
  }
  function syncSidebar() {
    const narrow = compact.matches;
    if (!narrow) compactOpen = false;
    frame.classList.toggle('drawer-mode', narrow);
    frame.classList.toggle('side-collapsed', !narrow && sideCollapsed);
    compactShade.hidden = !compactOpen;
    side.hidden = narrow && !compactOpen;
    side.inert = narrow ? !compactOpen : sideCollapsed;
    pane.inert = compactOpen;
    expand.hidden = !narrow && !sideCollapsed;
    expand.setAttribute('aria-expanded', String(!side.inert));
  }
  frame.append(compactShade);
  compactShade.onclick = closeCompactSide;
  frame.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !compactOpen) return;
    if (!hasOpenLayer()) closeCompactSide();
  });
  compact.addEventListener('change', syncSidebar);
  syncSidebar();
  return { close: closeCompactSide, get open() { return compactOpen; } };
}
