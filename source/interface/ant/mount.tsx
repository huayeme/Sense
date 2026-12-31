import { type ReactNode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ConfigProvider, theme } from 'antd';
import zhCN from 'antd/es/locale/zh_CN.js';

const html = document.documentElement;
// A single observer updates connected roots without retaining closed settings pages.
new MutationObserver(() => {
  for (const host of document.querySelectorAll('[data-ant-root]')) host.dispatchEvent(new Event('sense-theme'));
}).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
function Theme({ host, children }: { host: HTMLElement; children: ReactNode }) {
  const dark = useSyncExternalStore(update => {
    host.addEventListener('sense-theme', update);
    return () => host.removeEventListener('sense-theme', update);
  }, () => html.dataset.theme === 'dark');
  return <ConfigProvider locale={'default' in zhCN ? zhCN.default : zhCN} theme={{
    algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: { colorPrimary: dark ? '#77a9f9' : '#1672eb', borderRadius: 10, fontFamily: 'var(--font-sans)' },
  }}>{children}</ConfigProvider>;
}

// View methods are synchronous: the timeline measures nodes immediately after render.
export function mount(host: HTMLElement) {
  host.setAttribute('data-ant-root', '');
  const root = createRoot(host);
  return {
    render(children: ReactNode) { flushSync(() => root.render(<Theme host={host}>{children}</Theme>)); },
    unmount: () => root.unmount(),
  };
}
