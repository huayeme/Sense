import { useLayoutEffect, useRef, type ReactNode } from 'react';
import './typography.css';
import './prose.css';

export function Prose({ children }: { children: ReactNode }) {
  return <div className="sense-prose" onClick={event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    const target = document.getElementById(link.getAttribute('href')!.slice(1));
    if (!target || !event.currentTarget.contains(target)) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
    target.setAttribute('data-highlighted', '');
    target.onanimationend = () => target.removeAttribute('data-highlighted');
  }}>{children}</div>;
}

export function CodeCard({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="sense-code-card">
      <div className="sense-code-head">{header}</div>
      {children}
    </div>
  );
}

export function CodeBlock({ markup, wrap, folded, onMeasure }: {
  markup: string; wrap: boolean; folded: boolean; onMeasure(lines: number): void;
}) {
  const code = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = code.current!;
    const update = () => {
      const height = element.getBoundingClientRect().height;
      if (height) onMeasure(Math.round(height / parseFloat(getComputedStyle(element).lineHeight)));
    };
    const observer = new ResizeObserver(update);
    observer.observe(element); update();
    return () => observer.disconnect();
  }, [onMeasure]);
  return <pre data-wrap={wrap} data-folded={folded}><code ref={code} dangerouslySetInnerHTML={{ __html: markup }} /></pre>;
}
