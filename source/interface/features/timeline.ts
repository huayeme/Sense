import type { Actions, Conversation } from '../index.ts';

type Position = {bottom?: boolean; top?: number; anchor?: string; offset?: number};
export function createTimeline(body: HTMLElement, active: () => Conversation, scope: Actions['scope'], loadPage: Actions['loadPage']) {
  let item: Conversation | null = null, scrollTimer: ReturnType<typeof setTimeout>, previousTop = 0;
  let anchors: HTMLElement[] = [];
  function bind(next: Conversation | null) {
    item = next;
    anchors = [...body.querySelectorAll<HTMLElement>('[data-anchor]')];
  }
  function positionKey(item: Conversation) { return 'sense:position:' + JSON.stringify(scope(item)); }
  function saved(item: Conversation): Position | null | undefined {
    if (!item.id) return;
    try { return JSON.parse(sessionStorage.getItem(positionKey(item)) ?? 'null'); } catch { return null; }
  }
  function capture(): Position | undefined {
    if (!item?.turns?.length || !body.clientHeight) return;
    const top = body.scrollTop;
    if (!item.after && body.scrollHeight - top - body.clientHeight < 48) return { bottom: true };
    const edge = body.getBoundingClientRect().top;
    let lo = 0, hi = anchors.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (anchors[mid].getBoundingClientRect().bottom > edge) hi = mid;
      else lo = mid + 1;
    }
    const node = anchors[lo];
    return { top, anchor: node?.dataset.anchor, offset: node ? node.getBoundingClientRect().top - edge : 0 };
  }
  function save() {
    clearTimeout(scrollTimer);
    const position = capture();
    if (!item?.id || !position) return;
    try { sessionStorage.setItem(positionKey(item), JSON.stringify(position)); } catch {}
  }
  function restore(position?: Position | null) {
    if (!item) return;
    const node = position?.anchor && anchors.find(child => child.dataset.anchor === position.anchor);
    if (node) body.scrollTop += node.getBoundingClientRect().top - body.getBoundingClientRect().top - (position.offset ?? 0);
    else if (position && !position.bottom && !position.anchor) body.scrollTop = position.top ?? 0;
    else body.scrollTop = body.scrollHeight;
    previousTop = body.scrollTop;
  }
  body.addEventListener('scroll', () => {
    if (!item || item !== active() || !item.turns?.length) return;
    const top = body.scrollTop;
    const delta = top - previousTop;
    previousTop = top;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(save, 120);
    if (delta < 0 && top < 140 && item.before) loadPage('before');
    if (delta > 0 && body.scrollHeight - top - body.clientHeight < 140 && item.after) loadPage('after');
  }, { passive: true });
  window.addEventListener('pagehide', save);
  return { bind, capture, restore, saved, save };
}
