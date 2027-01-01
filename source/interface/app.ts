import { typeElement } from './atoms/typography.ts';
import type { MessageDraft, ViewState, View, Conversation, Actions, Turn, Thinking } from './index.ts';
import { deskDrawing } from './icons/desk.ts';
import { errorText } from './errors.ts';
import { createTimeline } from './features/timeline.ts';
import { i18n } from './i18n/index.ts';
import { setupMarkdown, enhanceMarkdown } from './components/markdown.ts';
import { renderAnswer, updateAnswer, syncAnswerAppearance } from './components/answer.ts';
import { createUsage } from './components/usage.ts';
import { setSessionTitle } from './components/session-row.ts';
import { unavailable } from './unavailable.ts';
import {
  createSkeleton, createTextarea,
  createTopbar,
  hasOpenModal,
  createButton,
  createTimelinePlaceholder,
  el,
  openConfirmDialog,
  showToast,
} from './components/index.ts';
import { mountSearch } from './features/search.ts';
import { createSettings } from './features/settings.ts';
import { archiveEntry } from './features/settings-index.ts';
import { mountSidebar } from './sidebar.ts';

export function mountApp(app: HTMLElement, compact: MediaQueryList, state: ViewState, actions: Actions,
  ui: typeof import('./screens/settings.js')): View {
  const { preferences } = state;
  const { selectSession, loadHistory, loadPage, warmRecent, scope, stopReply, sendMessage, logoutSite } = actions;
  let sidebar: ReturnType<typeof mountSidebar>;
  const { profile: profileState, appearance } = preferences;
  let syncModel: () => void, syncComposer: () => void, focusInput: () => void;

  const frame = el('div', 'sense-app-frame');

  const side = el('aside', 'sense-side');
  function confirmDiscardChanges() {
    return new Promise<boolean>(resolve => {
      openConfirmDialog({
        title: i18n.chat.discardTitle, action: i18n.chat.discard,
        tone: 'danger',
        onConfirm: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }

  const workspaces = ui.createWorkspaceView(state.workspace, actions, () => state.active.id, { confirm: openConfirmDialog, unavailable });
  function startBlankChat() {
    cancelPrompt();
    if (state.active.mode === 'empty') sidebar.close();
    else selectSession(null);
    focusInput();
  }

  let historyView: ReturnType<typeof ui.openHistory> | null;
  function sessionMeta(item: Conversation) {
    if (!item.id && !item.sending) return item.savedDrafts?.some(d => d.uncertain) ? i18n.chat.sendUnknown : i18n.chat.unsent;
    if (item.compaction) return i18n.chat.compacting;
    if (item.generation === 'running') return i18n.chat.generating;
    if (item.generation === 'stopped') return i18n.chat.stopped;
    return item.time ?? '';
  }

  function showHistory() {
    historyView = ui.openHistory(settingsModal, {
      title: archiveEntry.title,
      state, meta: item => !item.compaction && item.generation === 'running' ? i18n.chat.justNow : sessionMeta(item),
      onLeave() { historyView = null; },
      async onOpen(item) {
        await settingsModal.requestClose();
        if (!settingsModal.isOpen()) selectSession(item);
      },
      onRestore: () => unavailable(i18n.unsupported.restore),
      onDelete: deleteSessions,
      onExport: () => unavailable(i18n.unsupported.export),
    });
  }

  function deleteSessions(items: Conversation[]) {
    const single = items.length === 1;
    openConfirmDialog({
      action: i18n.chat.deleteChat, tone: 'danger',
      title: single ? i18n.chat.deleteTitle : i18n.chat.deleteManyTitle(items.length),
      description: single ? i18n.chat.deleteWarning(items[0].title ?? '') : i18n.chat.deleteManyWarning,
      onConfirm: () => unavailable(i18n.chat.deleteChat),
    });
  }

  const exportOptions = Object.entries(i18n.chat.formats).map(([value, format]) => ({
    value, label: i18n.chat.exportFormat(format), icon: 'download',
  }));

  function runSessionAction(item: Conversation, value: string) {
    if (value === 'compact') {
      const focus = createTextarea();
      focus.rows = 3;
      focus.ariaLabel = focus.placeholder = i18n.chat.compactFocus;
      return openConfirmDialog({
        title: i18n.chat.compact, description: i18n.chat.compactDescription(item.title ?? ''),
        content: focus, action: i18n.chat.compact, tone: 'primary',
        onConfirm() { void actions.compact(item, focus.value.trim() || undefined); },
      });
    }
    if (value === 'delete') return deleteSessions([item]);
    if (value === 'archive') return unavailable(i18n.unsupported.archive);
    if (value === 'star') return unavailable(item.starred ? i18n.unsupported.unfavorite : i18n.unsupported.favorite);
    unavailable(i18n.unsupported.export);
  }

  async function renameSession(item: Conversation, text: string) {
    const saved = await actions.rename(item, text);
    renderSidebar();
    if (state.active === item) setSessionTitle(chatTitle, item.title);
    return saved;
  }

  function confirmLogout() {
    openConfirmDialog({
      title: i18n.security.logoutTitle,
      description: i18n.security.logoutText,
      tone: 'destructive', action: i18n.security.logout,
      onConfirm: logoutSite, failure: i18n.security.logoutFailed,
    });
  }

  const sidebarView = ui.mountChatSidebar(side);
  const sessionKeys = new WeakMap<Conversation, string>();
  let sequence = 0;
  let promptRequest: { item: Conversation; controller: AbortController } | undefined;
  function cancelPrompt() {
    if (!promptRequest) return;
    promptRequest.controller.abort();
    promptRequest = undefined;
    renderSidebar();
  }
  async function openSessionPrompt(item: Conversation) {
    if (!item.id || promptRequest?.item === item) return;
    promptRequest?.controller.abort();
    const controller = new AbortController();
    promptRequest = { item, controller };
    renderSidebar();
    try {
      const prompt = await actions.readPrompt('session', item.id, controller.signal);
      if (!controller.signal.aborted && sidebar.visible && !hasOpenModal()) {
        ui.openSessionSettings(item, actions, prompt, showToast);
      }
    } catch {
      if (!controller.signal.aborted && sidebar.visible) showToast(i18n.prompts.loadFailed, 'error');
    } finally {
      if (promptRequest?.controller === controller) {
        promptRequest = undefined;
        renderSidebar();
      }
    }
  }
  function renderSidebar() {
    const ws = workspaces.current;
    const rows = new Map<string, Conversation>();
    const { chat } = i18n;
    sidebarView.update({
      workspace: ws.name, profile: profileState, loading: starting || ws.status === 'loading',
      error: ws.status === 'error' ? { onRetry: actions.retryWorkspace } : undefined,
      items: ws.sessions.filter(item => !item.archived).map(item => {
        // The first send can receive a server id while the row is already mounted.
        const id = sessionKeys.get(item) ?? String(++sequence);
        sessionKeys.set(item, id);
        rows.set(id, item);
        const running = item.generation === 'running';
        return {
          id, title: item.title ?? '', meta: running && !item.compaction ? chat.justNow : sessionMeta(item),
          unread: item.unread, starred: item.starred,
          busyLabel: promptRequest?.item === item ? chat.loading : item.compaction ? chat.compacting : running ? chat.running : undefined,
          onRename: item.id ? async text => { await renameSession(item, text); } : undefined,
          actions: item.id ? [
            { id: 'star', icon: 'star', label: item.starred ? chat.unfavorite : chat.favorite, onSelect: () => runSessionAction(item, 'star') },
            { id: 'settings', icon: 'settings', label: chat.settings, onSelect: () => void openSessionPrompt(item) },
            { id: 'compact', icon: 'minimize', label: chat.compact, onSelect: () => runSessionAction(item, 'compact') },
            ...exportOptions.map(option => ({ id: option.value, icon: 'download' as const, label: option.label,
              onSelect: () => runSessionAction(item, option.value) })),
            { id: 'archive', icon: 'archive', label: chat.archive, onSelect: () => runSessionAction(item, 'archive') },
            { id: 'delete', icon: 'trash', label: chat.deleteChat, destructive: true, onSelect: () => runSessionAction(item, 'delete') },
          ] : undefined,
        };
      }),
      current: sessionKeys.get(state.active),
      onSelect(id) {
        const item = rows.get(id);
        if (item === state.active) sidebar.close();
        else if (item) selectSession(item);
      },
      onCreate: startBlankChat, onCollapse: () => sidebar.collapse(),
      onSettings: () => { cancelPrompt(); void openSettingsCategory(); }, onLogout: confirmLogout,
    });
  }

  let starting = true;
  renderSidebar();

  const pane = el('div', 'sense-chat-pane');
  const expandHost = el('div', 'ui-topbar-trigger');
  const expandSideBtn = ui.mountTopbarButton(expandHost, {
    icon: 'sidebar', title: i18n.chat.expandSidebar, 'aria-label': i18n.chat.expandSidebar,
  }).button;
  const chatTitle = typeElement('span', 'subtitle', 'ui-topbar-title', i18n.chat.newTitle);
  const globalSearchBtn = el('div', 'ui-topbar-trigger');
  const usage = createUsage(ui.mountTopbarButton);
  const chatTop = createTopbar([expandHost, chatTitle], [usage.root, globalSearchBtn], 'chat');
  const chatBody = el('div', 'sense-chat-body');
  setupMarkdown(chatBody);
  const chatFoot = el('div', 'sense-chat-foot');
  let chatHeight = 0;
  new ResizeObserver(() => {
    const height = chatBody.clientHeight;
    if (height < chatHeight && chatBody.scrollHeight - chatBody.scrollTop <= chatHeight + 1) {
      chatBody.scrollTop = chatBody.scrollHeight;
    }
    chatHeight = height;
  }).observe(chatBody);

  function setQuote(text: string) {
    if (state.active.archived) return;
    actions.quote(state.active, text);
    syncComposer();
    if (state.active.mode === 'chat') focusInput();
  }
  const messageHost = el('div');
  const messages = ui.mountMessages(messageHost, setQuote);
  let messageKey = 0;
  let closePromptEditor: (() => void) | null;

  function openPromptEditor(turn: Turn, message: HTMLElement, trigger: HTMLElement, restore = false) {
    const source = state.active;
    const id = turn.id;
    if (!id || !turn.question || source.archived || source.sending || source.generation === 'running' || source.compaction) return;
    const drafts = source.questionDrafts ??= new Map();
    const draft = drafts.get(id) ?? { text: turn.question };
    if (draft.submitting) return;
    closePromptEditor?.();
    const previousScroll = chatBody.scrollTop;
    const atBottom = chatBody.scrollHeight - chatBody.clientHeight - previousScroll <= 1;
    source.editingTurn = id;
    drafts.set(id, draft);
    function discard() {
      drafts.delete(id);
      if (source.editingTurn === id) delete source.editingTurn;
    }
    const wrapper = el('div', 'sense-edit-question');
    message.replaceWith(wrapper);
    const editor = ui.mountQuestionEditor(wrapper, turn, draft, restore, async value => {
      draft.submitting = true;
      try {
        await actions.forkTurn(source, turn, { edit: value }, () => wrapper.isConnected);
        discard();
      } catch (error) {
        draft.submitting = false;
        if (source === state.active && !wrapper.isConnected && source.editingTurn === id) renderAppFrame(true);
        showToast(errorText(error as Error), 'error');
      }
    }, () => { discard(); close(true); });
    function close(restoreFocus = false) {
      editor.dispose();
      wrapper.replaceWith(message);
      closePromptEditor = null;
      chatBody.scrollTop = atBottom ? chatBody.scrollHeight : previousScroll;
      if (restoreFocus) trigger.focus({ preventScroll: true });
    }

    closePromptEditor = close;
    if (restore) return;
    if (atBottom) chatBody.scrollTop = chatBody.scrollHeight;
    wrapper.scrollIntoView({ block: 'nearest', container: 'nearest', behavior: 'instant' });
  }

  function buildTurn(turn: Turn) {
    const user = typeElement('div', 'body', 'sense-msg-user');
    const reply = el('div', 'sense-msg-ai');
    const tools = el('div');
    tools.hidden = !!turn.pending || !turn.answer;
    reply.append(...renderAnswer(turn, appearance), tools);
    user.hidden = !turn.question && !turn.attachments?.length;
    return {
      key: String(++messageKey), turn, user, reply, tools, streaming: !!turn.pending,
      edit: (button: HTMLButtonElement) => openPromptEditor(turn, user, button),
      restoreEditor: () => openPromptEditor(turn, user, user, true),
      async fork(action: 'question' | 'reply' | 'regenerate', button: HTMLButtonElement) {
        try { await actions.forkTurn(state.active, turn, action, () => button.isConnected); }
        catch (error) { showToast(errorText(error as Error), 'error'); }
      },
    };
  }

  function syncReadOnly() {
    if (state.active.archived) closePromptEditor?.();
    chatFoot.hidden = starting || state.active.mode === 'empty' || !!state.active.archived;
  }
  pane.append(chatTop, chatBody, chatFoot);
  const homeSkeleton = createSkeleton('home', { omitHeader: true });
  pane.append(homeSkeleton);
  function syncHome() {
    if (starting && state.catalog.status !== 'loading' && state.workspace.status !== 'loading') {
      starting = false;
      renderSidebar();
      syncReadOnly();
    }
    const waiting = starting;
    homeSkeleton.hidden = !waiting;
    chatBody.hidden = chatTitle.hidden = waiting;
    chatTop.classList.toggle('is-pending', waiting);
  }
  frame.append(side, pane);
  sidebar = mountSidebar({ compact, frame, side, pane, expand: expandSideBtn,
    collapseTarget: sidebarView.collapseTarget, onClose: cancelPrompt, warmRecent });
  app.append(frame, messageHost);

  function syncAppearance() {
    const greeting = chatBody.querySelector('.sense-greeting');
    if (greeting instanceof HTMLElement) greeting.hidden = !appearance.greeting;
    timeline.clearInactive();
    syncAnswerAppearance(chatBody, appearance);
  }

  const attachmentDrafts = new WeakMap<Conversation, ReturnType<typeof ui.createDraftFiles>>();

  function filesFor(item: Conversation) {
    let attachments = attachmentDrafts.get(item);
    if (!attachments) {
      attachments = ui.createDraftFiles();
      attachmentDrafts.set(item, attachments);
    }
    return attachments;
  }

  function currentDraft(item: Conversation): MessageDraft | undefined {
    const files = filesFor(item).files;
    if (item.messageDraft || item.quoteDraft || files.length) {
      return { text: item.messageDraft ?? '', quote: item.quoteDraft, files };
    }
  }

  function setDraft(item: Conversation, draft: MessageDraft) {
    item.messageDraft = draft.text;
    item.quoteDraft = draft.quote;
    const bar = filesFor(item);
    bar.clear();
    bar.addFiles(draft.files);
  }

  const savedBar = el('div', 'ui-alert-bar sense-saved-draft');
  savedBar.setAttribute('aria-live', 'polite');
  function syncSavedDraft(item: Conversation) {
    const drafts = item.savedDrafts;
    const draft = drafts?.[0];
    savedBar.replaceChildren();
    savedBar.hidden = !draft;
    if (!draft) return;
    const label = draft.uncertain ? i18n.chat.sendUnknown : i18n.chat.unsent;
    const preview = [draft.text, ...draft.files.map(file => file.name)].filter(Boolean).join(' · ') || draft.quote;
    const copy = typeElement('span', 'secondary', '', i18n.chat.draftPreview(label, preview ?? ''));
    const button = createButton(i18n.chat.switchDraft, { variant: 'plain', onClick() {
      const current = currentDraft(item);
      drafts.shift();
      if (current) drafts.push(current);
      setDraft(item, draft);
      syncSavedDraft(item);
      syncComposer();
      focusInput();
    } });
    savedBar.append(copy, button);
  }

  let disposeComposer: (() => void) | undefined;
  function buildComposer() {
    disposeComposer?.();
    const item = state.active;
    const draft = item.mode === 'empty';
    const placeholder = draft ? i18n.chat.placeholder : i18n.chat.followUp;
    const attachments = filesFor(item);
    type ModelChoice = NonNullable<ReturnType<typeof composerModel>['groups']>[number]['items'][number];
    type Level = { value: Thinking; label: string };
    const composer = ui.createComposer<ModelChoice, Level>({
      attachments,
      dropTarget: pane, empty: draft,
      templates: reload => actions.templates(item.id, reload), createTemplate: actions.createTemplate,
      onDraft: text => actions.draft(item, text),
      onSend: (text, files) => { void sendMessage(item, text, files); },
      onStop: () => { void stopReply(item); },
      onConfigureModel: () => {
        if (state.catalog.status === 'error') return settings.loadCatalog();
        void openSettingsCategory('models');
      },
      onUnavailable: hint => showToast(hint),
      quote: () => item.quoteDraft ?? '', clearQuote: () => setQuote(''),
    });
    disposeComposer = composer.dispose;
    focusInput = composer.focus;
    const automatic = { value: 'auto' as const, label: i18n.settings.modelDefault };
    syncModel = () => {
      syncHome();
      usage.update(item.usage);
      const availability = composerModel(item.selection ?? item.model);
      composer.setModel({ ...availability, onChange(choice) {
        actions.selectModel(item, choice.ref);
        syncModel();
      } });
      const levels = availability.choice?.levels;
      const items = [automatic, ...levels ?? []];
      const current = actions.resolveThinking(item);
      composer.setThinking({ items, current: items.find(option => option.value === current) ?? automatic,
        onChange({ value }) {
          actions.setThinking(item, value);
          syncModel();
        },
      });
      const missingHistory = item.mode === 'chat' && !item.turns;
      const waiting = missingHistory ? !!item.loading : !!availability.loading;
      composer.update({ draft: item.messageDraft ?? '', placeholder: draft ? placeholder : availability.hint || placeholder,
        archived: !!item.archived, loading: !!item.loading, waiting, blocked: missingHistory || waiting,
        running: item.generation === 'running' || !!item.compaction, compacting: !!item.compaction,
      });
    };
    syncComposer = () => {
      const running = item.generation === 'running' || !!item.compaction;
      if (running) closePromptEditor?.();
      messages.setRunning(running);
      syncModel();
    };
    syncComposer();
    return composer.root;
  }

  const timeline = createTimeline(chatBody, () => state.active, scope, loadPage, buildTurn);
  let mounted: Conversation | undefined, mountedMode: Conversation['mode'] | undefined;
  function renderAppFrame(preserve = false, follow = false) {
    const item = state.active;
    const { mode } = item;
    const same = mounted === item && mountedMode === mode;
    const position = follow ? null : (same && preserve && timeline.capture()) || timeline.saved(item);
    closePromptEditor?.();
    if (!same) {
      chatFoot.replaceChildren(savedBar);
      mounted = item;
      mountedMode = mode;
    }
    syncSavedDraft(item);
    if (mode === 'empty') {
      setSessionTitle(chatTitle, i18n.chat.newTitle);
      chatBody.className = 'sense-chat-body empty-mode';
      messages.update([], false, false);
      timeline.render(null);
      const greeting = typeElement('h2', compact.matches ? 'title' : 'display', 'sense-greeting', i18n.chat.greeting);
      greeting.append(Object.assign(el('img', 'sense-desk'), { src: deskDrawing, alt: '', width: 342, height: 146 }));
      greeting.hidden = !appearance.greeting;
      chatBody.replaceChildren(greeting, buildComposer());
    } else {
      setSessionTitle(chatTitle, item.title || i18n.chat.conversation);
      chatBody.className = 'sense-chat-body';
      const rows = timeline.render(item, item.turns ? null : createTimelinePlaceholder(!!item.loading, () => {
        loadHistory(item);
        renderAppFrame(true);
      }));
      messages.update([...rows], !!item.archived, item.generation === 'running' || !!item.compaction);
      if (same) syncComposer();
      else chatFoot.append(buildComposer());
      if (item.editingTurn) timeline.restoreEditor(item.editingTurn);
    }
    enhanceMarkdown(chatBody);
    syncReadOnly();
    chatHeight = chatBody.clientHeight;
    if (mode === 'chat') timeline.restore(position);
  }

  const settings = createSettings({
    app, ui, compact, workspaces, actions, catalog: state.catalog, syncModel: () => syncModel?.(), preferences,
    syncProfile: renderSidebar, syncAppearance, confirmDiscardChanges, showHistory, confirmLogout,
  });
  const { settingsModal, openSettingsCategory, composerModel } = settings;
  const triggerGlobalSearch = mountSearch({
    trigger: globalSearchBtn, ui, sidebar, chatBody, workspaces, sessionMeta, selectSession, settings, actions,
  });
  renderAppFrame();
  return {
    syncWorkspace() {
      if (starting) syncHome();
      else renderSidebar();
      historyView?.syncCurrent();
      triggerGlobalSearch.refresh();
      if (settingsModal.getActive() === 'workspace') settingsModal.refresh();
    },
    renderSessions: renderSidebar, renderAppFrame, syncModel: () => syncModel(),
    reloadModels: settings.loadCatalog,
    syncSession: renderSidebar,
    sidebarOpen: () => sidebar.open,
    canRestore: () => !attachmentDrafts.get(state.active)?.files.length && !hasOpenModal(),
    editing: () => Boolean(closePromptEditor),
    pageLoading: timeline.loading,
    savedAnchor: item => timeline.saved(item)?.anchor?.split(':')[0],
    beforeSelection() {
      CSS.highlights?.delete('sense-match');
      cancelPrompt();
      sidebar.close();
      closePromptEditor?.();
      timeline.save();
    },
    afterSelection() {
      renderSidebar();
      historyView?.syncCurrent();
      renderAppFrame();
    },
    prepareSend(item, model) {
      closePromptEditor?.();
      if (model) attachmentDrafts.get(item)!.clear();
      else {
        const { hint } = composerModel(item.selection ?? item.model);
        if (hint) showToast(hint);
      }
    },
    recoverDraft(item, draft) {
      if (draft.uncertain || currentDraft(item)) (item.savedDrafts ??= []).unshift(draft);
      else setDraft(item, draft);
    },
    focusComposer() {
      if (matchMedia('(pointer: fine)').matches && state.active.mode === 'chat') focusInput();
    },
    updateAnswer(turn, part) {
      const atBottom = chatBody.scrollHeight - chatBody.scrollTop - chatBody.clientHeight < 48;
      updateAnswer(turn, part, appearance);
      if (atBottom) chatBody.scrollTop = chatBody.scrollHeight;
    },
    showError: error => showToast(errorText(error), 'error'),
    showCompaction: status => showToast(status === 'done' ? i18n.chat.compactDone : i18n.chat.compactStopped),
    showLengthLimit: () => showToast(i18n.chat.lengthLimit),
    resume() {
      if (closePromptEditor || hasOpenModal()) return;
      loadHistory(state.active);
    },
  };
}
