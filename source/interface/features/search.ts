import type { Actions, SearchMatch, Prompt, Conversation, Layout } from '../index.ts';
import type { SearchOptions, SearchItem } from '../components/index.ts';
import type { Setting } from './settings-index.ts';
import type { createWorkspaceView } from './workspace.ts';
import type { createSettings } from './settings.ts';
import { i18n } from '../i18n/index.ts';
import {
  beginEntry, createException, createSkeleton,
  hasOpenModal,
  openGlobalSearchDialog,
} from '../components/index.ts';
import { searchableSettings, categories } from './settings-index.ts';

type Hit = SearchItem & ({type: 'session'; target: Conversation} | {type: 'setting'; prompt?: Prompt} & Setting |
  {type: 'message'; target: Conversation; role: string; turn?: string; query: string; open?: () => void});

export function mountSearch({
  mobile, side, sidebar, chatBody, workspaces, sessionMeta, selectSession, settings, actions,
}: {
  mobile: Layout | null; side: HTMLElement; sidebar: ReturnType<Layout['mountSidebar']>; chatBody: HTMLElement;
  workspaces: ReturnType<typeof createWorkspaceView>; sessionMeta(item: Conversation): string | undefined;
  actions: Pick<Actions, 'searchMessages' | 'locate'>;
  selectSession: Actions['selectSession']; settings: ReturnType<typeof createSettings>;
}) {
  function runGlobalSearch(rawQuery: string): ReturnType<SearchOptions<Hit>['search']> {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return [{ label: i18n.search.recent, icon: 'chat', items: workspaces.current.sessions
      .map(item => ({ type: 'session' as const, target: item, title: item.title ?? '', meta: sessionMeta(item), archived: item.archived }))
      .filter(item => !item.archived) }];
    const words = q.split(/\s+/);
    const matchText = (text: string) => words.every(w => text.toLowerCase().includes(w));

    const sessions = workspaces.current.sessions;
    const byId = new Map(sessions.map(s => [s.id, s]));
    const titleHits: Hit[] = [];
    const msgHits: Hit[] = [];
    function addMessage(target: Conversation, turn: string | undefined, role: string, title: string) {
      const name = target.title ?? '';
      msgHits.push({ type: 'message', target, turn, role, title, query: q,
        detail: mobile ? (role === 'user' ? i18n.search.question(name) : i18n.search.answer(name)) : name,
        meta: mobile ? undefined : role === 'user' ? i18n.chat.user : i18n.search.assistant });
    }
    for (const hit of matches) {
      let target = byId.get(hit.id);
      if (!target) {
        target = { mode: 'chat', id: hit.id, title: hit.title, time: new Date(hit.updatedAt).toLocaleDateString() };
        byId.set(hit.id, target);
      }
      if (hit.role !== 'title') addMessage(target, hit.turn, hit.role, hit.text);
    }
    for (const target of byId.values()) {
      const title = target.title ?? '';
      if (matchText(title)) titleHits.push({ type: 'session', target, title, meta: sessionMeta(target) });
      // Unpersisted messages only exist in the current tab.
      for (const turn of target.turns ?? []) {
        if (turn.id) continue;
        if (turn.question && turn.question !== title && matchText(turn.question)) addMessage(target, turn.id, 'user', turn.question);
        if (turn.answer && matchText(turn.answer)) addMessage(target, turn.id, 'assistant', turn.answer);
      }
    }

    const settingHits = searchableSettings
      .filter(s => matchText(s.title))
      .slice(0, 6)
      .map(s => ({ type: 'setting' as const, ...s, icon: categories.find(category => category.id === s.catId)?.icon }));

    return [
      { label: i18n.chat.conversation, icon: 'chat', items: titleHits },
      { label: i18n.search.messages, icon: 'fileText', items: msgHits },
      { label: i18n.chat.systemSettings, icon: 'settings', items: settingHits },
    ];
  }

  async function handleGlobalSearchSelect(item: Hit) {
    if (item.type === 'session' || item.type === 'message') {
      if (item.type === 'message' && item.open) item.open();
      else selectSession(item.target);
      if (item.type === 'message') {
        const role = item.role === 'assistant' ? 'reply' : 'user';
        const message = item.turn ? chatBody.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(item.turn)}:${role}"]`)
          : Array.from(chatBody.querySelectorAll<HTMLElement>(role === 'reply' ? '.sense-msg-ai' : '.sense-msg-user')).at(-1);
        if (!message) return;
        const words = item.query.split(/\s+/);
        const ranges: Range[] = [];
        for (const block of message.querySelectorAll(':scope > span, :scope > .markdown')) {
          const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const value = node.textContent?.toLowerCase() ?? '';
            for (const word of words) {
              const at = value.indexOf(word);
              if (at < 0 || at + word.length > (node.textContent?.length ?? 0)) continue;
              const range = new Range();
              range.setStart(node, at);
              range.setEnd(node, at + word.length);
              ranges.push(range);
            }
          }
        }
        if (CSS.highlights && ranges.length) CSS.highlights.set('sense-match', new Highlight(...ranges));
        const rect = (ranges[0] ?? message).getBoundingClientRect();
        chatBody.scrollTop += rect.top - chatBody.getBoundingClientRect().top - (chatBody.clientHeight - rect.height) / 2;
      }
    } else if (item.type === 'setting') {
      if (!await settings.openSettingsCategory(item.catId, item.page, item.prompt)) return;
      settings.revealSetting(item);
    }
  }

  let refresh: (() => void) | undefined;
  let controller: AbortController | undefined, timer: ReturnType<typeof setTimeout>;
  let last = '', status: 'loading' | 'ready' | 'failed' = 'ready', matches: SearchMatch[] = [];
  function reset() {
    clearTimeout(timer);
    controller?.abort();
    matches = [];
    last = '';
    status = 'ready';
  }
  function placeholderView(query: string) {
    const workspace = workspaces.searchState?.();
    if (workspace || !actions?.searchMessages) return workspace;
    if (last !== query) {
      reset();
      if (!query) return;
      last = query;
      status = 'loading';
      const { signal } = controller = new AbortController();
      timer = setTimeout(async () => {
        try {
          const results = await actions.searchMessages(query, signal);
          if (signal.aborted) return;
          matches = results;
          status = 'ready';
        } catch {
          if (signal.aborted) return;
          status = 'failed';
        }
        refresh?.();
      }, 160);
    }
    if (status === 'loading') return createSkeleton('search');
    if (status === 'failed') return createException('failed', () => { reset(); refresh?.(); });
  }
  const triggerGlobalSearch = () => {
    refresh = openGlobalSearchDialog<Hit>({
      onClose() { reset(); refresh = undefined; },
      placeholderView,
      prepare(item, button, select) {
        if (item.type === 'message' && item.turn) {
          const request = new AbortController();
          const done = beginEntry(button, request);
          if (done) void actions.locate(item.target, item.turn, request.signal).then(open => {
            done();
            if (request.signal.aborted || !button.isConnected) return;
            item.open = open;
            select();
          }, () => done(request.signal.aborted ? undefined : i18n.chat.loadFailed));
          return true;
        }
        if (item.type !== 'setting' || !item.page) return false;
        const pending = settings.preparePrompt(item.page, button);
        if (!pending) return false;
        void pending.then(prompt => { if (prompt) { item.prompt = prompt; select(); } });
        return true;
      },
      title: i18n.search.global,
      search: runGlobalSearch,
      onSelect: handleGlobalSearchSelect,
    });
  };

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() !== 'k') return;
    if (hasOpenModal() || (mobile && !side.hidden)) return;
    if (!mobile) sidebar.close();
    event.preventDefault();
    triggerGlobalSearch();
  });
  return Object.assign(triggerGlobalSearch, { refresh: () => refresh?.() });
}
