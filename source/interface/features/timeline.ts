import type { Actions, Conversation, Direction, Turn } from '../index.ts';

type Position = {bottom?: boolean; top?: number; anchor?: string; offset?: number};
// After browsing many pages, a cached conversation can dwarf any one API
// response. Keep the data, but only remount the reading window on return.
const initialBlocks = 64;
function pageStart(turns: Turn[], end: number) {
  let first = end, blocks = 0;
  while (first > 0) {
    blocks += 1 + turns[first - 1].parts.length;
    if (blocks > initialBlocks && first < end) break;
    first--;
  }
  return first;
}

export function createTimeline(body: HTMLElement, active: () => Conversation, scope: Actions['scope'],
  loadPage: Actions['loadPage'], redraw: () => void) {
  let item: Conversation | null = null, scrollTimer: ReturnType<typeof setTimeout>, previousTop = 0;
  let anchors: HTMLElement[] = [];
  let first = 0, head: Turn | undefined;
  function start(next: Conversation, position?: Position | null) {
    const turns = next.turns ?? [];
    // A refresh can replace the underlying page; offsets from the old
    // snapshot are meaningful only while the head of that page is stable.
    if (next !== item || head !== turns[0]) {
      const anchor = next.editingTurn ?? position?.anchor?.split(':')[0];
      const at = anchor ? turns.findIndex(turn => turn.id === anchor) : -1;
      first = next === item && head ? 0 : pageStart(turns, at < 0 ? turns.length : at + 1);
    } else if (first >= turns.length) first = 0;
    return first;
  }
  function reveal(id: string) {
    if (!first || !item?.turns) return;
    const index = item.turns.findIndex(turn => turn.id === id);
    if (index >= 0 && index < first) {
      first = pageStart(item.turns, index + 1);
      redraw();
    }
  }
  function load(direction: Direction, automatic = false) {
    if (direction === 'before' && first && item?.turns) {
      first = pageStart(item.turns, first);
      redraw();
    } else if (!automatic || item?.failedPages?.[direction] !== item?.[direction]) void loadPage(direction);
  }
  // A page of dense tools may be just one turn, and reading preferences
  // can hide all those tools. Fill only until the user can scroll.
  let fillFrame: number | undefined;
  function scheduleFill() {
    if (fillFrame !== undefined || (!first && !item?.before && !item?.after)) return;
    fillFrame = requestAnimationFrame(() => {
      fillFrame = undefined;
      if (!item || item !== active() || !body.clientHeight || body.scrollHeight > body.clientHeight + 1) return;
      if (first || item.before) load('before', true);
      else if (item.after) load('after', true);
    });
  }
  new ResizeObserver(scheduleFill).observe(body);
  function bind(next: Conversation | null) {
    item = next;
    head = item?.turns?.[0];
    anchors = [...body.querySelectorAll<HTMLElement>('[data-anchor]')];
    scheduleFill();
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
    if (delta < 0 && top < 140 && (first || item.before)) load('before', true);
    if (delta > 0 && body.scrollHeight - top - body.clientHeight < 140 && item.after) load('after', true);
  }, { passive: true });
  window.addEventListener('pagehide', save);
  return { start, load, reveal, bind, capture, restore, saved, save, scheduleFill };
}
