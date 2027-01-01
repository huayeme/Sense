import type { ComponentProps } from 'react';
import styles from './styles/chat.module.css';

type BoxProps = ComponentProps<'div'>;

export function SidebarFrame(props: BoxProps) {
  return <div {...props} className={styles.sidebar} />;
}

export function ComposerFrame(props: BoxProps) {
  return <div {...props} className={styles.composer} />;
}

export function OutgoingMessage(props: BoxProps) {
  return <div {...props} className={styles.outgoing} />;
}

export function MessageBubble(props: BoxProps) {
  return <div {...props} className={styles.bubble} />;
}
