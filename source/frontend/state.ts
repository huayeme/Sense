import type { ConversationActions, Preferences, ViewState } from '../interface/index.ts';
import { cache } from './cache.ts';
import { requestJson } from './session.ts';
import { titles } from '../interface/index.ts';

const initial = Object.freeze({ policy: 'block', status: 'loading', mode: 'empty' });

export function createState(preferences: Preferences): ViewState {
  const workspace = { status: initial.status, name: titles.app, dir: '', sessions: [], policy: initial.policy, resources: [], packages: [] };
  const catalog = { status: initial.status, providers: [], readOnly: true, defaultModel: null };
  return { workspace, catalog, preferences, active: { mode: initial.mode } };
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
