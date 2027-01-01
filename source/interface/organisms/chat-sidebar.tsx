import type { Ref } from 'react';
import { Avatar } from '../atoms/avatar.tsx';
import { Button } from '../atoms/button.tsx';
import { SidebarAction, SidebarFooter, SidebarFrame, SidebarHeader, SidebarList } from '../atoms/chat.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Stack } from '../atoms/layout.tsx';
import { ScrollArea } from '../atoms/scroll-area.tsx';
import { Text } from '../atoms/text.tsx';
import { i18n } from '../i18n/index.ts';
import { RetryState } from '../molecules/retry-state.tsx';
import { SkeletonGroup } from '../molecules/skeleton-group.tsx';
import { ConversationList, type ConversationListProps } from './conversation-list.tsx';

export interface ChatSidebarProps extends ConversationListProps {
  workspace: string;
  profile: { displayName: string; avatar?: string | null };
  collapseRef?: Ref<HTMLButtonElement>;
  onCollapse: () => void;
  onCreate: () => void;
  onSettings: () => void;
  onLogout: () => void;
  loading?: boolean;
  error?: { onRetry: () => void };
}

export function ChatSidebar({
  workspace, profile, collapseRef, onCollapse, onCreate, onSettings, onLogout, loading, error, ...list
}: ChatSidebarProps) {
  const { chat, security, ui } = i18n;
  const raw = profile.displayName.trim();
  const name = !raw || raw === 'User' ? chat.user : raw;
  return (
    <SidebarFrame role="navigation" aria-label={ui.sidebar}>
      <SidebarHeader>
        <Stack grow><Heading level={2} variant="subtitle" truncate>{workspace}</Heading></Stack>
        <Button ref={collapseRef} variant="ghost" icon="sidebar" aria-label={chat.collapseSidebar} onClick={onCollapse} />
      </SidebarHeader>
      <SidebarAction>
        <Button icon="newChat" onClick={onCreate}>{chat.create}</Button>
      </SidebarAction>
      <SidebarList>
        <ScrollArea aria-label={chat.conversation}>
          <Stack gap="lg">
            {error && <RetryState message={i18n.recovery.sessions} retryLabel={chat.retry} loading={loading} onRetry={error.onRetry} />}
            {loading && !list.items.length && !error
              ? <SkeletonGroup label={chat.loading} rows={['text', 'control', 'control', 'control']} />
              : <ConversationList {...list} />}
          </Stack>
        </ScrollArea>
      </SidebarList>
      <SidebarFooter>
        <Avatar name={name} src={profile.avatar ?? undefined} size="sm" decorative />
        <Stack grow><Text truncate>{name}</Text></Stack>
        <Button variant="ghost" icon="settings" aria-label={chat.systemSettings} onClick={onSettings} />
        <Button variant="ghostDanger" icon="logout" aria-label={security.logout} onClick={onLogout} />
      </SidebarFooter>
    </SidebarFrame>
  );
}
