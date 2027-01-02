import type { ComponentProps, ReactNode } from 'react';
import { Icon } from './icon.tsx';
import { Spinner } from './spinner.tsx';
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

export function ConversationProgress({ label, compacting, inline }: { label: string; compacting: boolean; inline: boolean }) {
  return <div className={styles.convMore} data-inline={inline || undefined} role="status" aria-label={label}>
    {compacting ? <span className={styles.compacting}><Icon name="minimize" tone="inherit" /></span> : <Spinner size="sm" decorative />}
  </div>;
}

export function ConversationMoreSlot({ notice, children, inline }: {
  notice?: { label: string; failed: boolean }; children?: ReactNode; inline: boolean;
}) {
  return <div className={styles.convMore} data-inline={inline || undefined}>
    {notice && <span className={styles.convDot} data-failed={notice.failed || undefined} role="img" aria-label={notice.label} />}
    {children && <div className={styles.convMenu}>{children}</div>}
  </div>;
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
