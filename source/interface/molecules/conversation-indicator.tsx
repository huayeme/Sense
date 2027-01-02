import type { ReactNode } from 'react';
import { ConversationMoreSlot, ConversationProgress } from '../atoms/chat.tsx';
import { i18n } from '../i18n/index.ts';

export type ConversationStatus = 'loading' | 'generating' | 'compacting' | 'completed' | 'failed';

// One slot across the sidebar, search and archive. Only the sidebar supplies a menu.
export function ConversationIndicator({ status, menu }: { status?: ConversationStatus; menu?: ReactNode }) {
  const { chat } = i18n;
  const inline = menu === undefined;
  if (status === 'generating' || status === 'compacting' || status === 'loading') {
    return <ConversationProgress inline={inline} label={chat[status]} compacting={status === 'compacting'} />;
  }
  const notice = status && { failed: status === 'failed', label: status === 'failed' ? chat.taskFailed : chat.unread };
  return <ConversationMoreSlot inline={inline} notice={notice}>{menu}</ConversationMoreSlot>;
}
