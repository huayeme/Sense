import type { ComponentProps } from 'react';
import styles from './styles/chat.module.css';

type BoxProps = ComponentProps<'div'>;

export function SidebarFrame(props: BoxProps) {
  return <div {...props} className={styles.sidebar} />;
}

export function SidebarHeader(props: BoxProps) {
  return <div {...props} className={styles.sideHeader} />;
}

export function SidebarAction(props: BoxProps) {
  return <div {...props} className={styles.sideAction} />;
}

export function SidebarList(props: BoxProps) {
  return <div {...props} className={styles.sideList} />;
}

export function SidebarFooter(props: BoxProps) {
  return <div {...props} className={styles.sideFooter} />;
}

export function ConversationGroupHeading(props: BoxProps) {
  return <div {...props} className={styles.convHeading} />;
}

export function ConversationRowFrame(props: BoxProps) {
  return <div {...props} className={styles.convRow} />;
}

export function ConversationMoreSlot(props: BoxProps) {
  return <div {...props} className={styles.convMore} />;
}

export function ComposerFrame(props: BoxProps) {
  return <div {...props} className={styles.composer} />;
}

export function ComposerToolbar(props: BoxProps) {
  return <div {...props} className={styles.composerTools} />;
}

export function ComposerControls(props: BoxProps) {
  return <div {...props} className={styles.composerControls} />;
}

export function ComposerDivider() {
  return <span aria-hidden="true" className={styles.composerDivider} />;
}

export function GenerationIndicator({ label }: { label: string }) {
  return <div className={styles.generating} role="status" aria-label={label}>
    <span /><span /><span />
  </div>;
}

export function TurnGroup(props: BoxProps) {
  return <div {...props} className={styles.turn} />;
}

export function MessageGroup({ align, persistent, revealed, ...props }: BoxProps & { align?: 'start' | 'end'; persistent?: boolean; revealed?: boolean }) {
  return <div {...props} data-align={align} data-persistent={persistent || undefined} data-revealed={revealed || undefined} className={styles.messageBlock} />;
}

export function MessageActions(props: BoxProps) {
  return <div {...props} className={styles.messageActions} />;
}

export function OutgoingMessage(props: BoxProps) {
  return <div {...props} className={styles.outgoing} />;
}

export function MessageBubble(props: BoxProps) {
  return <div {...props} className={styles.bubble} />;
}
