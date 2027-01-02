import type { ComponentProps } from 'react';
import { usePortalSettings } from './theme.tsx';
import styles from './styles/surface.module.css';

type BoxProps = ComponentProps<'div'>;

export type SurfaceProps = BoxProps & {
  variant: 'viewer' | 'workspace' | 'search' | 'suggestions' | 'canvas' | 'base' | 'group' | 'card' | 'panel' | 'dialog' | 'drawer' | 'popover' | 'menu' | 'picker' | 'list' | 'tooltip' | 'notice';
};

export function Surface({ variant, ...props }: SurfaceProps) {
  return <div {...props} className={styles[variant]} />;
}

export function Backdrop({ swipe, ...props }: BoxProps & { swipe?: boolean }) {
  return <div {...props} className={swipe ? styles.swipeBackdrop : styles.backdrop} />;
}

export function LayerViewport({ notice, ...props }: BoxProps & { notice?: boolean }) {
  return <div {...props} className={notice ? styles.noticeViewport : styles.viewport} />;
}

export function useAnchoredPopup(kind: 'panel' | 'hint' = 'panel') {
  const { container, anchorGap } = usePortalSettings();
  return {
    container,
    positioner: {
      className: kind === 'hint' ? styles.hintPosition : styles.position,
      sideOffset: anchorGap,
    },
  };
}

export function SurfaceHeader(props: BoxProps) {
  return <div {...props} className={styles.header} />;
}

export function SurfaceTitle({ variant = 'title', ...props }: ComponentProps<'h2'> & {
  variant?: 'title' | 'subtitle' | 'label';
}) {
  return <h2 {...props} className={styles[variant]} />;
}

export function SurfaceDescription({ variant = 'description', ...props }: ComponentProps<'p'> & {
  variant?: 'description' | 'intro' | 'detail';
}) {
  return <p {...props} className={styles[variant]} />;
}

export function SurfaceBody({ variant = 'body', ...props }: BoxProps & { variant?: 'body' | 'scroll' | 'compact' }) {
  return <div {...props} className={styles[variant]} />;
}

export function ActionRow(props: BoxProps) {
  return <div {...props} className={styles.actions} />;
}

export function NoticeIcon(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.icon} />;
}
