import type { Actions, SearchMatch, Prompt, Conversation, Turn } from '../index.ts';
import type { SearchItem } from '../ui.ts';
import type { Setting } from './settings-index.ts';
import type { createWorkspaceView } from '../screens/workspace.tsx';
import type { createSettings } from './settings.ts';
import { i18n } from '../i18n/index.ts';
import type { mountSidebar } from '../sidebar.ts';
import { openGlobalSearchDialog, type SearchOptions } from '../screens/search.tsx';
import { hasOpenModal } from '../screens/feedback.tsx';
import { searchableSettings, categories } from './settings-index.ts';
import { conversationSummary } from './conversation-status.ts';

type Hit = SearchItem & ({type: 'session'; target: Conversation} | {type: 'setting'; prompt?: Prompt} & Setting |
  {type: 'message'; target: Conversation; role: string; turn?: string; query: string; open?: () => void});

export function mountSearch({
  sidebar, chatBody, workspaces, selectSession, revealTurn, settings, actions,
}: {
  sidebar: ReturnType<typeof mountSidebar>; chatBody: HTMLElement;
  workspaces: ReturnType<typeof createWorkspaceView>;
  actions: Pick<Actions, 'searchMessages' | 'locate' | 'retryWorkspace'>;
  selectSession: Actions['selectSession']; revealTurn(id: string): void; settings: ReturnType<typeof createSettings>;
}) {
  // A session update rebuilds the rows without changing the query or keyboard target.
  const remoteSessions = new Map<string, Conversation>();
  const localMessages = new WeakMap<Turn, { question: object; answer: object }>();
  const listFailure = { label: i18n.recovery.sessions, retry: actions.retryWorkspace };
  const historyFailure = { label: i18n.search.historyFailed, retry: retryHistory };
  const partialHistory = { label: i18n.search.historyPartial, retry: retryHistory };

  function runGlobalSearch(rawQuery: string): ReturnType<SearchOptions<Hit>['search']> {
    const q = rawQuery.trim().toLowerCase();
    updateHistory(q);
    const workspace = workspaces.current;
    const listState = {
      loading: workspace.status === 'loading',
      failure: workspace.status === 'error' ? listFailure : undefined,
    };
    const sessionHit = (target: Conversation): Hit => ({
      type: 'session', identity: target, target, title: target.title ?? '', ...conversationSummary(target),
    });
    if (!q) return [{ ...listState, label: i18n.search.recent, items: workspace.sessions.filter(item => !item.archived).map(sessionHit) }];
    const words = q.split(/\s+/);
    const matchText = (text: string) => words.every(w => text.toLowerCase().includes(w));

    // Several first sends can coexist before any of them has a server id.
    const targets = new Set(workspace.sessions);
    const byId = new Map(workspace.sessions.filter(s => s.id).map(s => [s.id, s]));
    const titleHits: Hit[] = [];
    const msgHits: Hit[] = [];
    function addMessage(target: Conversation, turn: string | undefined, role: string, title: string, identity: object) {
      const name = target.title || i18n.chat.newTitle;
      msgHits.push({ type: 'message', identity, target, turn, role, title, query: q,
        detail: role === 'user' ? i18n.search.question(name) : i18n.search.answer(name) });
    }
    for (const hit of matches) {
      let target = byId.get(hit.id);
      if (!target) {
        target = remoteSessions.get(hit.id) ?? {
          mode: 'chat', id: hit.id, title: hit.title, time: new Date(hit.updatedAt).toLocaleDateString(),
        };
        remoteSessions.set(hit.id, target);
        byId.set(hit.id, target);
        targets.add(target);
      }
      if (hit.role !== 'title') addMessage(target, hit.turn, hit.role, hit.text, hit);
    }
    for (const target of targets) {
      const title = target.title ?? '';
      if (matchText(title)) titleHits.push(sessionHit(target));
      // Unpersisted messages only exist in the current tab.
      for (const turn of target.turns ?? []) {
        if (turn.id) continue;
        const keys = localMessages.get(turn) ?? { question: {}, answer: {} };
        localMessages.set(turn, keys);
        if (turn.question && turn.question !== title && matchText(turn.question)) addMessage(target, turn.id, 'user', turn.question, keys.question);
        if (turn.answer && matchText(turn.answer)) addMessage(target, turn.id, 'assistant', turn.answer, keys.answer);
      }
    }

    const settingHits = searchableSettings
      .filter(s => matchText(s.title) || s.aliases?.some(matchText))
      .slice(0, 6)
      .map(s => ({ type: 'setting' as const, identity: s, ...s, icon: categories.find(category => category.id === s.catId)?.icon }));

    return [
      { label: i18n.chat.conversation, items: titleHits, ...listState },
      { label: i18n.chat.systemSettings, items: settingHits },
      { label: i18n.search.messages, items: msgHits, loading: status === 'loading',
        failure: status === 'partial' ? partialHistory : status === 'failed' ? historyFailure : undefined },
    ];
  }

  async function handleGlobalSearchSelect(item: Hit) {
    if (item.type === 'session' || item.type === 'message') {
      if (item.type === 'message' && item.open) item.open();
      else selectSession(item.target);
      if (item.type === 'message') {
        if (item.turn) revealTurn(item.turn);
        const role = item.role === 'assistant' ? 'reply' : 'user';
        const message = item.turn ? chatBody.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(item.turn)}:${role}"]`)
          : Array.from(chatBody.querySelectorAll<HTMLElement>(role === 'reply' ? '[data-message=reply]' : '[data-message=user]')).at(-1);
        if (!message) return;
        const words = item.query.split(/\s+/);
        const ranges: Range[] = [];
        for (const block of message.querySelectorAll('[data-searchable]')) {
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
  let last = '', status: 'loading' | 'ready' | 'partial' | 'failed' = 'ready', matches: SearchMatch[] = [];
  function reset() {
    clearTimeout(timer);
    controller?.abort();
    matches = [];
    remoteSessions.clear();
    last = '';
    status = 'ready';
  }
  function retryHistory() {
    updateHistory(last, true);
    refresh?.();
  }
  function updateHistory(query: string, retry = false) {
    if (last === query && !retry) return;
    if (!retry) reset();
    if (!query) return;
    last = query;
    status = 'loading';
    const { signal } = controller = new AbortController();
    timer = setTimeout(async () => {
      try {
        const results = await actions.searchMessages(query, signal);
        if (signal.aborted) return;
        matches = results.hits;
        status = results.partial ? 'partial' : 'ready';
      } catch {
        if (signal.aborted) return;
        matches = [];
        status = 'failed';
      }
      refresh?.();
    }, 160);
  }
  const triggerGlobalSearch = () => {
    refresh = openGlobalSearchDialog<Hit>({
      onClose() { reset(); refresh = undefined; },
      async prepare(item, signal) {
        if (item.type === 'message' && item.turn) {
          item.open = await actions.locate(item.target, item.turn, signal);
        } else if (item.type === 'setting' && item.page) {
          try { item.prompt = await settings.preparePrompt(item.page, signal); }
          catch { return i18n.prompts.loadFailed; }
        }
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
    if (hasOpenModal() || sidebar.open) return;
    event.preventDefault();
    triggerGlobalSearch();
  });
  return Object.assign(triggerGlobalSearch, { refresh: () => refresh?.() });
}
