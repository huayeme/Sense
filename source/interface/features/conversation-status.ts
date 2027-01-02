import type { Conversation } from '../index.ts';
import type { ConversationStatus } from '../ui.ts';
import { i18n } from '../i18n/index.ts';

export function conversationStatus(item: Conversation, loading = false): ConversationStatus | undefined {
  if (item.compaction) return 'compacting';
  if (item.generation === 'running') return 'generating';
  return loading ? 'loading' : item.unread;
}

export function conversationSummary(item: Conversation) {
  const status = conversationStatus(item);
  if (status) return { status };
  if (!item.id && !item.sending) {
    return { meta: item.savedDrafts?.some(d => d.receipt) ? i18n.chat.sendUnknown : i18n.chat.unsent };
  }
  return { meta: item.time };
}
