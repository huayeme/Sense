import type { Conversation, ConversationActions, Preferences, ViewState } from '../interface/index.ts';
import type { Summary } from './api.d.ts';
import { cache } from './cache.ts';
import { requestJson } from './session.ts';
import { titles } from '../interface/index.ts';

const initial = Object.freeze({ status: 'loading', mode: 'empty' });

export function createState(preferences: Preferences): ViewState {
  const workspace = { status: initial.status, name: titles.app, dir: '', sessions: [], packages: [] };
  const catalog = { status: initial.status, providers: [], readOnly: true, defaultModel: null };
  return { workspace, catalog, preferences, active: { mode: initial.mode } };
}

export function compactionHint(code?: string) {
  if (code === 'NOTHING_TO_COMPACT') return 'tooShort';
  if (code === 'ALREADY_COMPACTED') return 'alreadyCompacted';
}

// Only opening the conversation acknowledges a notice. Background work can
// temporarily cover it, but a later success must not conceal an unread failure.
export function recordOutcome(item: Conversation, active: Conversation, status: Summary['status']) {
  if (item === active || status === 'running' || status === 'stopped') return;
  if (status === 'failed') item.unread = 'failed';
  else item.unread ??= 'completed';
}

export function conversationActions(): ConversationActions {
  return {
    async rename(item, title) {
      if (!item.id) throw new Error('NOT_FOUND');
      const saved = await requestJson('rename', { id: item.id, title }, AbortSignal.timeout(15000));
      cache.invalidate('chats');
      item.title = saved.title;
      return saved.title;
    },
    draft(item, text) { item.messageDraft = text; },
    quote(item, text) { item.quoteDraft = text.replace(/\s+/g, ' ').trim(); },
    selectModel(item, model) { item.selection = model; },
    setThinking(item, level) { item.thinking = level; },
    preparePrompt(item, prompt) { item.initialPrompt = prompt; },
  };
}
