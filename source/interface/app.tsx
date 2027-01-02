import { createWorkspaceView } from './screens/workspace.tsx';
import { openHistory } from './screens/history.tsx';
import { openSessionSettings } from './screens/prompts.tsx';
import { mountMessages } from './screens/messages.tsx';
import { mountChatSidebar, createComposer, createDraftFiles } from './screens/chat.tsx';
import { Textarea } from './ui.ts';
import { mountFrame } from './screens/frame.tsx';
import { hasOpenModal, openConfirmDialog, showToast, toast } from './screens/feedback.tsx';
import type { MessageDraft, ViewState, View, Conversation, Actions, Turn, Thinking } from './index.ts';
import { errorText } from './errors.ts';
import { createTimeline } from './features/timeline.ts';
import { conversationStatus } from './features/conversation-status.ts';
import { i18n } from './i18n/index.ts';
import { mountSearch } from './features/search.ts';
import { createSettings } from './features/settings.ts';
import { archiveEntry } from './features/settings-index.ts';
import { mountSidebar } from './sidebar.ts';

export { createAccess } from './access.tsx';

export function mountApp(app: HTMLElement, compact: MediaQueryList, state: ViewState, actions: Actions): View {
  const { preferences } = state;
  const { selectSession, loadHistory, loadPage, warmRecent, scope, stopReply, sendMessage, logoutSite } = actions;
  let sidebar: ReturnType<typeof mountSidebar>;
  const { profile: profileState, appearance } = preferences;
  let syncModel: () => void, syncComposer: () => void, focusInput: () => void;

  const frame = mountFrame(app, {
    title: i18n.chat.newTitle, empty: true, waiting: true, archived: false, greeting: appearance.greeting,
  }, () => triggerGlobalSearch());
  const { side, pane, body: chatBody } = frame;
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

  const workspaces = createWorkspaceView(state.workspace, () => state.active.id);
  function scopedMessage(message: string, item?: Conversation) {
    return item && item !== state.active ? i18n.ui.withMeta(item.title || i18n.chat.newTitle, message) : message;
  }
  function startBlankChat() {
    cancelPrompt();
    if (state.active.mode === 'empty') sidebar.close();
    else selectSession(null);
    focusInput();
  }

  let historyView: ReturnType<typeof openHistory> | null;
  function showHistory() {
    historyView = openHistory(settingsModal, {
      title: archiveEntry.title,
      state,
      onLeave() { historyView = null; },
      async onOpen(item) {
        await settingsModal.requestClose();
        if (!settingsModal.isOpen()) selectSession(item);
      },
    });
  }

  function confirmCompaction(item: Conversation) {
    let focus = '';
    openConfirmDialog({
      title: i18n.chat.compact, description: i18n.chat.compactDescription(item.title ?? ''),
      content: <Textarea aria-label={i18n.chat.compactFocus} placeholder={i18n.chat.compactFocus} onValueChange={value => { focus = value; }} />,
      action: i18n.chat.compact, tone: 'primary',
      onConfirm() { void actions.compact(item, focus.trim() || undefined); },
    });
  }

  async function renameSession(item: Conversation, text: string) {
    const saved = await actions.rename(item, text);
    renderSessions();
    if (state.active === item) frame.update({ title: item.title || i18n.chat.conversation });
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

  const sidebarView = mountChatSidebar(side);
  const sessionKeys = new WeakMap<Conversation, string>();
  const moreButtons = new WeakMap<Conversation, HTMLButtonElement>();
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
        // The loading spinner replaced the original trigger. Resolve the live one on close.
        openSessionSettings(item, actions, prompt, showToast, () => sidebar.visible
          ? moreButtons.get(item) ?? sidebarView.collapseTarget() : frame.expand);
      }
    } catch {
      if (!controller.signal.aborted && sidebar.visible) showToast(scopedMessage(i18n.prompts.loadFailed, item), 'error');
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
    const unavailable = (label: string) => ({ disabled: true, label: i18n.ui.withMeta(label, i18n.unsupported.notSupported) } as const);
    sidebarView.update({
      workspace: ws.name, profile: profileState, loading: starting || ws.status === 'loading',
      error: ws.status === 'error' ? { onRetry: actions.retryWorkspace } : undefined,
      items: ws.sessions.filter(item => !item.archived).map(item => {
        // The first send can receive a server id while the row is already mounted.
        const id = sessionKeys.get(item) ?? String(++sequence);
        sessionKeys.set(item, id);
        rows.set(id, item);
        return {
          id, title: item.title ?? '', starred: item.starred,
          status: conversationStatus(item, promptRequest?.item === item),
          moreRef(button) {
            if (button) moreButtons.set(item, button);
            else moreButtons.delete(item);
          },
          onRename: item.id ? async text => { await renameSession(item, text); } : undefined,
          actions: item.id ? [
            { id: 'star', icon: 'star', ...unavailable(item.starred ? chat.unfavorite : chat.favorite) },
            { id: 'settings', group: 'conversation', icon: 'settings', label: chat.settings, onSelect: () => void openSessionPrompt(item) },
            { id: 'compact', group: 'conversation', icon: 'minimize', label: chat.compact, onSelect: () => confirmCompaction(item) },
            { id: 'export', group: 'conversation', icon: 'download', ...unavailable(chat.exportChat) },
            { id: 'archive', group: 'storage', icon: 'archive', ...unavailable(chat.archive) },
            { id: 'delete', group: 'storage', icon: 'trash', destructive: true, ...unavailable(chat.deleteChat) },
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
    state.active.draftError = undefined;
    actions.quote(state.active, text);
    syncComposer();
    if (state.active.mode === 'chat') focusInput();
  }
  const timeline = createTimeline(chatBody, () => state.active, scope, loadPage, () => renderAppFrame(true));
  function retryHistory() {
    loadHistory(state.active);
    renderAppFrame(true);
  }
  function refreshAction(item: Conversation) {
    if (item.mode === 'empty' || !item.refreshFailed) return;
    return { retry: retryHistory, loading: !!item.loading, disabled: !!(item.sending || item.paging) };
  }
  const messages = mountMessages(frame.timeline, appearance, setQuote, timeline.load, retryHistory, buildTurn);
  let closePromptEditor: (() => void) | null;

  function openPromptEditor(turn: Turn, trigger?: HTMLElement, restore = false) {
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
    const editorActive = () => closePromptEditor === close && source === state.active;
    messages.edit({ turn, draft, restore, async onSave(value) {
      draft.submitting = true;
      try {
        await actions.forkTurn(source, turn, { edit: value }, editorActive);
        discard();
      } catch (error) {
        draft.submitting = false;
        draft.error = errorText(error as Error);
        if (source === state.active && !editorActive() && source.editingTurn === id) renderAppFrame(true);
      }
    }, onCancel() { discard(); close(true); } });
    function close(restoreFocus = false) {
      messages.edit();
      closePromptEditor = null;
      chatBody.scrollTop = atBottom ? chatBody.scrollHeight : previousScroll;
      if (restoreFocus) trigger?.focus({ preventScroll: true });
    }

    closePromptEditor = close;
    if (restore) return;
    if (atBottom) chatBody.scrollTop = chatBody.scrollHeight;
    chatBody.querySelector(`[data-anchor="${CSS.escape(id)}:user"]`)?.scrollIntoView({ block: 'nearest', container: 'nearest', behavior: 'instant' });
  }

  function buildTurn(turn: Turn) {
    return {
      turn,
      edit: (button: HTMLButtonElement) => openPromptEditor(turn, button),
      async fork(action: 'question' | 'reply' | 'regenerate', button: HTMLButtonElement) {
        const source = state.active;
        try { await actions.forkTurn(source, turn, action, () => button.isConnected); }
        catch (error) { showToast(scopedMessage(errorText(error as Error), source), 'error'); }
      },
    };
  }

  function syncReadOnly() {
    if (state.active.archived) closePromptEditor?.();
    frame.update({ archived: !!state.active.archived });
  }
  function syncHome() {
    if (starting && state.catalog.status !== 'loading' && state.workspace.status !== 'loading') {
      starting = false;
      renderSidebar();
      frame.update({ waiting: false });
    }
  }
  sidebar = mountSidebar({ compact, body: chatBody, shade: frame.shade, side, pane, expand: frame.expand,
    collapseTarget: sidebarView.collapseTarget, onClose: cancelPrompt, warmRecent });

  function syncAppearance() {
    frame.update({ greeting: appearance.greeting });
    messages.refresh();
    timeline.scheduleFill();
  }

  const attachmentDrafts = new WeakMap<Conversation, ReturnType<typeof createDraftFiles>>();

  function filesFor(item: Conversation) {
    let attachments = attachmentDrafts.get(item);
    if (!attachments) {
      attachments = createDraftFiles();
      attachmentDrafts.set(item, attachments);
    }
    return attachments;
  }

  function currentDraft(item: Conversation): MessageDraft | undefined {
    const files = filesFor(item).files;
    if (item.messageDraft || item.quoteDraft || files.length) {
      return { text: item.messageDraft ?? '', quote: item.quoteDraft, files, error: item.draftError };
    }
  }

  function setDraft(item: Conversation, draft: MessageDraft) {
    item.draftError = draft.error;
    item.messageDraft = draft.text;
    item.quoteDraft = draft.quote;
    const bar = filesFor(item);
    bar.clear();
    bar.addFiles(draft.files);
  }

  function syncSavedDraft(item: Conversation) {
    const drafts = item.savedDrafts;
    const draft = drafts?.find(d => d.receipt?.status !== 'running' || item.generation === 'error');
    if (!drafts || !draft) return frame.update({ draft: undefined });
    const label = draft.receipt ? i18n.chat.sendUnknown : draft.error ? i18n.chat.recoveredDraft : i18n.chat.unsent;
    const preview = [draft.text, ...draft.files.map(file => file.name)].filter(Boolean).join(' · ') || draft.quote;
    frame.update({ draft: { preview: i18n.chat.draftPreview(label, preview ?? ''), error: draft.error && errorText(draft.error), swap() {
      const index = drafts.indexOf(draft);
      if (index < 0) return;
      const current = currentDraft(item);
      drafts.splice(index, 1);
      if (current) drafts.push(current);
      setDraft(item, draft);
      syncSavedDraft(item);
      syncComposer();
      focusInput();
    } } });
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
    const composer = createComposer<ModelChoice, Level>({
      attachments, host: draft ? frame.home : frame.foot,
      dropTarget: pane, empty: draft, enter: preferences.enter,
      templates: reload => actions.templates(item.id, reload), createTemplate: actions.createTemplate,
      draftError: () => item.draftError && errorText(item.draftError),
      onEdit: () => { item.draftError = undefined; },
      onDraft: text => actions.draft(item, text),
      onSend: (text, files) => { void sendMessage(item, text, files); },
      onStop: () => { void stopReply(item); },
      onConfigureModel: () => {
        if (state.catalog.status === 'error') return settings.loadCatalog();
        void openSettingsCategory('models');
      },
      quote: () => item.quoteDraft ?? '', clearQuote: () => setQuote(''),
    });
    disposeComposer = composer.dispose;
    focusInput = composer.focus;
    syncModel = () => {
      syncHome();
      const availability = composerModel(item.selection ?? item.model);
      composer.setModel({ ...availability, onChange(choice) {
        item.draftError = undefined;
        actions.selectModel(item, choice.ref);
        syncModel();
      } });
      const items = availability.choice?.levels ?? [];
      const current = actions.resolveThinking(item);
      composer.setThinking({ items, current: items.find(option => option.value === current),
        onChange({ value }) {
          actions.setThinking(item, value);
          syncModel();
        },
      });
      const missingHistory = item.mode === 'chat' && !item.turns;
      const compacting = !!item.compaction;
      frame.setCompacting(compacting);
      composer.update({ draft: item.messageDraft ?? '', placeholder,
        archived: !!item.archived, blocked: missingHistory || !!availability.loading,
        running: item.generation === 'running' || compacting, compacting,
      });
    };
    syncComposer = () => {
      const running = item.generation === 'running' || !!item.compaction;
      if (running) closePromptEditor?.();
      messages.setRunning(running);
      syncModel();
    };
    syncComposer();
  }

  let mounted: Conversation | undefined, mountedMode: Conversation['mode'] | undefined;
  let streamFrame: number | undefined;
  function renderAppFrame(preserve = false, follow = false) {
    // A full snapshot (including a switch or final reply) already paints
    // every delta received so far. Never scroll the next chat for an old one.
    if (streamFrame !== undefined) cancelAnimationFrame(streamFrame);
    streamFrame = undefined;
    const item = state.active;
    const { mode } = item;
    const same = mounted === item && mountedMode === mode;
    const position = follow ? null : (same && preserve && timeline.capture()) || timeline.saved(item);
    closePromptEditor?.();
    if (!same) {
      mounted = item;
      mountedMode = mode;
    }
    const empty = mode === 'empty';
    frame.update({ empty, title: empty ? i18n.chat.newTitle : item.title || i18n.chat.conversation, refresh: refreshAction(item) });
    syncSavedDraft(item);
    messages.update(empty ? undefined : item, timeline.start(item, position));
    timeline.bind(empty ? null : item);
    if (same) syncComposer();
    else buildComposer();
    if (item.editingTurn) {
      const turn = item.turns?.find(turn => turn.id === item.editingTurn);
      if (turn) openPromptEditor(turn, undefined, true);
    }
    syncReadOnly();
    chatHeight = chatBody.clientHeight;
    if (mode === 'chat') timeline.restore(position);
  }

  const settings = createSettings({
    compact, workspaces, actions, catalog: state.catalog, syncModel: () => syncModel?.(), preferences,
    syncProfile: renderSidebar, syncAppearance, confirmDiscardChanges, showHistory, confirmLogout,
  });
  const { settingsModal, openSettingsCategory, composerModel } = settings;
  const triggerGlobalSearch = mountSearch({
    sidebar, chatBody, workspaces, selectSession, revealTurn: timeline.reveal, settings, actions,
  });
  function renderSessions() {
    if (starting) syncHome();
    else renderSidebar();
    historyView?.refresh();
    triggerGlobalSearch.refresh();
  }
  renderAppFrame();
  return {
    syncWorkspace() {
      renderSessions();
      if (settingsModal.getActive() === 'workspace') settingsModal.refresh();
    },
    renderSessions, renderAppFrame, syncModel: () => syncModel(),
    reloadModels: settings.loadCatalog,
    syncSession: renderSessions, syncSavedDraft,
    sidebarOpen: () => sidebar.open,
    canRestore: () => !attachmentDrafts.get(state.active)?.files.length && !hasOpenModal(),
    editing: () => Boolean(closePromptEditor),
    pageLoading(item, direction, loading) {
      messages.loading(item, direction, loading);
      if (item === state.active && item.refreshFailed) frame.update({ refresh: refreshAction(item) });
    },
    savedAnchor: item => timeline.saved(item)?.anchor?.split(':')[0],
    beforeSelection() {
      CSS.highlights?.delete('sense-match');
      cancelPrompt();
      sidebar.close();
      closePromptEditor?.();
      timeline.save();
    },
    afterSelection() {
      renderSessions();
      renderAppFrame();
    },
    prepareSend(item, model) {
      closePromptEditor?.();
      if (model) attachmentDrafts.get(item)!.clear();
      else syncModel();
    },
    recoverDraft(item, draft) {
      if (draft.receipt || currentDraft(item)) (item.savedDrafts ??= []).unshift(draft);
      else setDraft(item, draft);
    },
    focusComposer() {
      if (matchMedia('(pointer: fine)').matches && state.active.mode === 'chat') focusInput();
    },
    updateAnswer(turn) {
      // Both transports have already applied the event to the pending turn.
      // Coalesce only the paint and scroll measurement, never the events.
      if (streamFrame !== undefined) return;
      streamFrame = requestAnimationFrame(() => {
        streamFrame = undefined;
        const atBottom = chatBody.scrollHeight - chatBody.scrollTop - chatBody.clientHeight < 48;
        messages.stream(turn);
        if (atBottom) chatBody.scrollTop = chatBody.scrollHeight;
      });
    },
    showError: (error, item) => showToast(scopedMessage(errorText(error), item), 'error'),
    showLiveReconnect(visible) {
      const id = 'chat-reconnecting';
      if (visible) toast.show({ id, title: i18n.chat.reconnecting, type: 'loading', persistent: true });
      else toast.dismiss(id);
    },
    showCompaction: (item, status) => showToast(scopedMessage(status === 'done' ? i18n.chat.compactDone
      : status === 'stopped' ? i18n.chat.compactStopped : i18n.errors[status], item), status === 'done' ? 'success' : 'info'),
    resume() {
      if (settingsModal.getActive() === 'security') settingsModal.refresh();
      if (closePromptEditor || hasOpenModal()) return;
      loadHistory(state.active);
    },
  };
}
