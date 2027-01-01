import type { ReactNode } from 'react';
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

export function TableCard({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <div className="sense-table-card">
      <div className="sense-table-action">{action}</div>
      <div className="sense-table-scroll">{children}</div>
    </div>
  );
}

export function CodeBlock({ markup, wrap }: { markup: string; wrap: boolean }) {
  return <pre data-wrap={wrap}><code dangerouslySetInnerHTML={{ __html: markup }} /></pre>;
}
