import { createRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { ModalLayer, SettingsPanel, type SettingsEntry } from '../ui.ts';
import { mountOverlay } from './screen.tsx';
import { i18n } from '../i18n/index.ts';

// A page owns its draft and its write. Navigation checks both without
// inspecting DOM attributes or depending on how that page is mounted.
export interface FormGuard { dirty: boolean; submitting?: boolean }
interface Page {
  title: string; refreshParent?: boolean; guard?: FormGuard;
  render(container: HTMLElement, page: PageContext): void;
  beforeLeave?: () => Promise<boolean>;
  onBack?: () => void; onEscape?: () => boolean;
}
interface PageContext { back(): Promise<boolean> }
interface Category extends SettingsEntry {
  startsGroup?: boolean;
  onSearch?(query: string): void;
}
interface Navigation {
  title: string; compact: MediaQueryList; categories: Category[];
  onLeave(): void; confirmDiscard(): Promise<boolean>;
  renderContent(content: HTMLElement, id: string): void;
}
export type Modal = ReturnType<typeof createNavigationModal>;

export function createNavigationModal({ title, categories, compact, onLeave, renderContent, confirmDiscard }: Navigation) {
  const groups: Category[][] = [];
  for (const item of categories) {
    if (item.startsGroup || !groups.length) groups.push([]);
    groups.at(-1)!.push(item);
  }
  const popup = createRef<HTMLDivElement>();
  const rail = createRef<HTMLDivElement>();
  const content = createRef<HTMLDivElement>();
  const stack: (Page & { key: number; ref: RefObject<HTMLDivElement | null>; trigger: HTMLElement | null; setting?: string })[] = [];
  let view: ReturnType<typeof mountOverlay> | undefined;
  let active: string | null = null, navigation = 0, leaving = false;
  // The category stays mounted under its subpages and across layout changes.
  let categoryGuard: FormGuard = { dirty: false };
  let homeTrigger: HTMLElement | undefined;
  let pendingReveal: string | undefined;
  function render() {
    const top = stack.at(-1);
    const current = categories.find(item => item.id === active);
    const label = top?.title || current?.label || title;
    return <ModalLayer variant="workspace" popupRef={popup} title={label} onClose={requestClose}
      onEscape={() => { if (!top?.onEscape?.()) void goBack(); }}>
      <SettingsPanel rootTitle={title} title={label} navigationRef={rail} contentRef={content} pages={stack}
        back={{ label: i18n.ui.back, onClick: goBack }}
        close={{ label: i18n.ui.closeTitle(title), onClick: requestClose }}
        navigation={{ groups, current: active ?? undefined, async onSelect(id, query) {
          if (await select(id) && query) categories.find(item => item.id === id)?.onSearch?.(query);
        } }} />
    </ModalLayer>;
  }
  function sync() { if (view) flushSync(view.refresh); }
  function refresh() {
    if (content.current && active) renderContent(content.current, active);
  }
  function layout() {
    if (!compact.matches && !active) { active = categories[0].id; refresh(); }
    sync();
  }
  function clear() {
    while (stack.length) stack.pop()!.onBack?.();
    onLeave();
    pendingReveal = undefined;
    categoryGuard = { dirty: false };
    navigation++;
  }
  async function requestClose() {
    if (!view || !await canLeave()) return;
    compact.removeEventListener('change', layout);
    clear();
    view.dispose(); view = undefined;
    active = null; homeTrigger = undefined;
  }
  async function canLeave(topOnly = false) {
    const modal = popup.current;
    const submitting = () => categoryGuard.submitting || stack.some(page => page.guard?.submitting);
    if (leaving || submitting()) return false;
    const top = stack.at(-1);
    if (document.activeElement instanceof HTMLInputElement && modal?.contains(document.activeElement)) document.activeElement.blur();
    if (submitting()) return false;
    leaving = true;
    try {
      if (top?.beforeLeave && (!await top.beforeLeave() || stack.at(-1) !== top)) return false;
      const dirty = topOnly && top ? top.guard?.dirty : categoryGuard.dirty || stack.some(page => page.guard?.dirty);
      return !dirty || (await confirmDiscard() && top === stack.at(-1));
    } finally { leaving = false; }
  }
  async function select(id: string | null) {
    if (!stack.length && active === id) return true;
    if (!await canLeave()) return false;
    const focused = document.activeElement;
    if (!active && id && focused instanceof HTMLElement && rail.current?.contains(focused)) homeTrigger = focused;
    clear(); active = id;
    sync(); refresh();
    if (content.current) content.current.scrollTop = 0;
    if (compact.matches || !rail.current?.contains(focused)) {
      (!id && homeTrigger?.isConnected ? homeTrigger : popup.current)?.focus({ preventScroll: true });
    }
    return true;
  }
  function reveal(key: string) {
    const page = stack.at(-1)?.ref.current ?? content.current;
    const target = page?.querySelector<HTMLElement>(`[data-setting-key="${CSS.escape(key)}"]`);
    pendingReveal = target ? undefined : key;
    if (!target) return;
    const controls = 'input:enabled:not([type=hidden]), textarea:enabled, button:enabled, [role=button], [role=radio][tabindex="0"], [role=switch]';
    const focus = target.matches(controls) ? target : target.querySelector<HTMLElement>(controls) ?? target;
    if (!focus.matches(controls)) focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', container: 'nearest' });
  }
  async function pop(force = false) {
    const top = stack.at(-1);
    if (!top || leaving || (!force && (!await canLeave(true) || stack.at(-1) !== top))) return false;
    stack.pop(); top.onBack?.(); navigation++;
    sync();
    if (!stack.length && top.refreshParent !== false) refresh();
    if (top.trigger?.isConnected) top.trigger.focus({ preventScroll: true });
    else if (top.setting) reveal(top.setting);
    else popup.current?.focus({ preventScroll: true });
    return true;
  }
  function goBack() {
    if (stack.length) return pop();
    return compact.matches && active ? select(null) : requestClose();
  }
  function pushSubpage(page: Page): PageContext {
    const focused = document.activeElement;
    const entry = { ...page, key: ++navigation, ref: createRef<HTMLDivElement>(),
      trigger: focused instanceof HTMLElement && popup.current?.contains(focused) ? focused : null,
      setting: focused?.closest<HTMLElement>('[data-setting-key]')?.dataset.settingKey };
    stack.push(entry); sync();
    const ctx = { back: () => stack.at(-1) === entry ? pop(true) : Promise.resolve(false) };
    page.render(entry.ref.current!, ctx);
    popup.current?.focus({ preventScroll: true });
    return ctx;
  }
  return {
    open() {
      if (view) return;
      if (!compact.matches) active ??= categories[0].id;
      view = mountOverlay(render);
      compact.addEventListener('change', layout);
      refresh();
    },
    get categoryGuard() { return categoryGuard; },
    async canDiscard(guard: FormGuard) {
      const top = stack.at(-1);
      return guard === (top ? top.guard : categoryGuard) && await canLeave(true);
    },
    captureNavigation() {
      const visit = navigation;
      return () => !!view && visit === navigation;
    },
    revealPending() { if (pendingReveal) reveal(pendingReveal); },
    requestClose, reveal, select, pushSubpage, refresh, isOpen: () => !!view, getActive: () => active,
  };
}
