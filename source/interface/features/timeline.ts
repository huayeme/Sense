import type { Actions, Conversation, Turn, Direction } from '../index.ts';
import { createPageControl, el } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';

type Position = {bottom?: boolean; top?: number; anchor?: string; offset?: number};
type Row = import('../screens/messages.tsx').MessageRow & { restoreEditor(): void; reply: HTMLElement; streaming: boolean };
interface Timeline {
  item: Conversation; stream: HTMLElement; nodes: Map<Turn, Row>; anchors: HTMLElement[];
  before: ReturnType<typeof createPageControl>; after: ReturnType<typeof createPageControl>;
}

export function createTimeline(body: HTMLElement, active: () => Conversation, scope: Actions['scope'],
  loadPage: Actions['loadPage'], buildTurn: (turn: Turn) => Row) {
  const recent = new Map<string, Timeline>();
  let view: Timeline | undefined | null, scrollTimer: ReturnType<typeof setTimeout>, previousTop = 0;
  function positionKey(item: Conversation) { return 'sense:position:' + JSON.stringify(scope(item)); }
  function saved(item: Conversation): Position | null | undefined {
    if (!item.id) return;
    try { return JSON.parse(sessionStorage.getItem(positionKey(item)) ?? 'null'); } catch { return null; }
  }
  function capture(): Position | undefined {
    if (!view?.stream.isConnected || !view.nodes.size || !body.clientHeight) return;
    const top = body.scrollTop;
    if (!view.after.root.isConnected && body.scrollHeight - top - body.clientHeight < 48) return { bottom: true };
    const edge = body.getBoundingClientRect().top;
    const anchors = view.anchors;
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
    if (!view?.item.id || !position) return;
    try { sessionStorage.setItem(positionKey(view.item), JSON.stringify(position)); } catch {}
  }
  function restore(position?: Position | null) {
    if (!view) return;
    const node = position?.anchor && view.anchors.find(child => child.dataset.anchor === position.anchor);
    if (node) body.scrollTop += node.getBoundingClientRect().top - body.getBoundingClientRect().top - (position.offset ?? 0);
    else if (position && !position.bottom && !position.anchor) body.scrollTop = position.top ?? 0;
    else body.scrollTop = body.scrollHeight;
    previousTop = body.scrollTop;
  }
  function pageButton(direction: Direction) {
    return createPageControl(i18n.history[direction], () => loadPage(direction));
  }
  function render(item: Conversation | null, placeholder?: HTMLElement | null) {
    if (view?.item !== item) {
      view = item?.id ? recent.get(positionKey(item)) : null;
      if (item && !view) view = { item, stream: el('div', 'sense-stream'), nodes: new Map(), anchors: [],
        before: pageButton('before'), after: pageButton('after') };
      body.replaceChildren();
      if (view) body.append(view.stream);
    }
    if (!view || !item) return [];
    if (item.id) {
      const key = positionKey(item);
      recent.delete(key);
      recent.set(key, view);
      if (recent.size > 3) recent.delete(recent.keys().next().value!);
    }
    const { stream, before, after } = view;
    if (before.loading !== (item.paging === 'before')) before.setLoading(item.paging === 'before');
    if (after.loading !== (item.paging === 'after')) after.setLoading(item.paging === 'after');
    const nodes = new Map<Turn, Row>();
    const children: HTMLElement[] = [];
    if (item.before) children.push(before.root);
    for (const turn of item.turns ?? []) {
      let row = view.nodes.get(turn);
      if (!row || row.streaming || turn.pending) row = buildTurn(turn);
      if (turn.id && !row.user.dataset.anchor) {
        row.user.dataset.anchor = turn.id + ':user';
        row.reply.dataset.anchor = turn.id + ':reply';
      }
      nodes.set(turn, row);
      children.push(row.user, row.reply);
    }
    if (placeholder) children.push(placeholder);
    if (item.after && !item.sending) children.push(after.root);
    view.nodes = nodes;
    view.anchors = children.filter(node => !node.hidden && node.dataset.anchor);
    const retained = new Set<Element>(children);
    for (const child of [...stream.children]) if (!retained.has(child)) child.remove();
    let cursor = stream.firstChild;
    for (const child of children) {
      if (child !== cursor) stream.insertBefore(child, cursor);
      else cursor = cursor.nextSibling;
    }
    return nodes.values();
  }
  function loading(item: Conversation, direction: Direction, value: boolean) {
    if (view?.item === item) view[direction].setLoading(value);
  }
  body.addEventListener('scroll', () => {
    if (!view || view.item !== active() || !view.nodes.size) return;
    const top = body.scrollTop;
    const delta = top - previousTop;
    previousTop = top;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(save, 120);
    if (delta < 0 && top < 140 && view.item.before) loadPage('before');
    if (delta > 0 && body.scrollHeight - top - body.clientHeight < 140 && view.item.after) loadPage('after');
  }, { passive: true });
  window.addEventListener('pagehide', save);
  function clearInactive() { recent.clear(); }
  function restoreEditor(id: string) {
    const turn = view?.item.turns?.find(turn => turn.id === id);
    if (turn) view?.nodes.get(turn)?.restoreEditor();
  }
  return { render, loading, capture, restore, saved, save, clearInactive, restoreEditor };
}
