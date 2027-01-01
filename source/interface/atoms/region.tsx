import { useEffect, useRef, type ComponentProps, type Ref } from 'react';
import styles from './styles/region.module.css';

type RegionKind = 'split' | 'rail' | 'shade' | 'column' | 'bar' | 'scroll' | 'dock' | 'inset' | 'bounded' | 'fill';

function canInnerScroll(target: EventTarget | null, boundary: HTMLElement, dy: number) {
  let node = target instanceof Element ? target : null;
  while (node && node !== boundary) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      if (dy > 0 && node.scrollTop > 1) return true;
      if (dy < 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function attachOverscroll(el: HTMLElement) {
  let startX = 0, startY = 0, pullStartY: number | null = null;
  let axis: 'v' | 'h' | null = null;
  let wheelOffset = 0;
  let springTimer: number | undefined;
  let clearTimer: number | undefined;

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clearTimers = () => { clearTimeout(springTimer); clearTimeout(clearTimer); };
  const release = () => {
    clearTimers();
    wheelOffset = 0;
    pullStartY = null;
    if (!el.dataset.overscroll) return;
    el.dataset.overscroll = 'spring';
    el.style.setProperty('--overscroll', '0px');
    clearTimer = window.setTimeout(() => {
      delete el.dataset.overscroll;
      el.style.removeProperty('--overscroll');
    }, 300);
  };
  const damp = (raw: number, max: number, factor: number) => Math.sign(raw) * max * (1 - 1 / (1 + Math.abs(raw) / factor));
  const atEdge = (pullDown: boolean) => pullDown
    ? el.scrollTop <= 1
    : el.scrollTop + el.clientHeight >= el.scrollHeight - 1;

  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1 || reduced()) { axis = 'h'; return; }
    clearTimers();
    delete el.dataset.overscroll;
    el.style.removeProperty('--overscroll');
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    pullStartY = null;
    axis = null;
  }
  function onTouchMove(e: TouchEvent) {
    if (e.touches.length !== 1 || axis === 'h') return;
    const x = e.touches[0].clientX, y = e.touches[0].clientY;
    const dx = x - startX, dy = y - startY;
    if (!axis) {
      if (Math.hypot(dx, dy) < 6) return;
      axis = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h';
      if (axis === 'h') return;
    }
    if (canInnerScroll(e.target, el, dy)) return;
    if (pullStartY === null) {
      if (!atEdge(dy > 0)) return;
      pullStartY = y;
    }
    const raw = y - pullStartY;
    if ((raw > 0 && !atEdge(true)) || (raw < 0 && !atEdge(false))) {
      pullStartY = null;
      delete el.dataset.overscroll;
      el.style.removeProperty('--overscroll');
      return;
    }
    el.dataset.overscroll = 'pull';
    el.style.setProperty('--overscroll', `${damp(raw, 44, 110).toFixed(1)}px`);
  }
  function onWheel(e: WheelEvent) {
    if (reduced() || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || !e.deltaY) return;
    const pullDown = e.deltaY < 0;
    if (!atEdge(pullDown) || canInnerScroll(e.target, el, -e.deltaY)) return;
    clearTimers();
    wheelOffset = Math.max(-140, Math.min(140, wheelOffset - e.deltaY * 0.45));
    el.dataset.overscroll = 'pull';
    el.style.setProperty('--overscroll', `${damp(wheelOffset, 22, 80).toFixed(1)}px`);
    springTimer = window.setTimeout(release, 110);
  }

  el.addEventListener('touchstart', onTouchStart, { passive: true });
  el.addEventListener('touchmove', onTouchMove, { passive: true });
  el.addEventListener('touchend', release, { passive: true });
  el.addEventListener('touchcancel', release, { passive: true });
  el.addEventListener('wheel', onWheel, { passive: true });
  return () => {
    clearTimers();
    el.removeEventListener('touchstart', onTouchStart);
    el.removeEventListener('touchmove', onTouchMove);
    el.removeEventListener('touchend', release);
    el.removeEventListener('touchcancel', release);
    el.removeEventListener('wheel', onWheel);
  };
}

function assignRef(ref: Ref<HTMLDivElement> | undefined, node: HTMLDivElement | null) {
  if (typeof ref === 'function') ref(node);
  else if (ref) ref.current = node;
}

export function Region({ kind, centered, narrow, limited, fade, ref, ...props }: ComponentProps<'div'> & {
  kind: RegionKind; centered?: boolean; narrow?: boolean; limited?: boolean; fade?: boolean;
}) {
  const local = useRef<HTMLDivElement>(null);
  const elastic = kind === 'inset' || kind === 'scroll';
  useEffect(() => {
    if (!elastic || !local.current) return;
    return attachOverscroll(local.current);
  }, [elastic]);
  return <div {...props} ref={node => { local.current = node; assignRef(ref, node); }} className={styles[kind]}
    data-centered={centered || undefined} data-narrow={narrow || undefined}
    data-limited={limited || undefined} data-fade={fade || undefined} />;
}
