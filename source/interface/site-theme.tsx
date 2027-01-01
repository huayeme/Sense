import { useSyncExternalStore, type ReactNode } from 'react';
import { ThemeProvider } from './atoms/theme.tsx';

// Public access, the application and its independently mounted overlays all
// follow the same document state. Only the site entry chooses the breakpoint.
const root = document.documentElement;
export const siteOverlays = document.querySelector<HTMLDivElement>('#overlays')!;
const overlayRef = { current: siteOverlays };
const listeners = new Set<() => void>();
const observer = new MutationObserver(() => listeners.forEach(update => update()));
function subscribe(update: () => void) {
  if (!listeners.size) observer.observe(root, { attributes: true, attributeFilter: ['data-sense-theme', 'data-platform'] });
  listeners.add(update);
  return () => {
    listeners.delete(update);
    if (!listeners.size) observer.disconnect();
  };
}
const readTheme = () => root.dataset.senseTheme === 'dark' ? 'dark' : 'light';
const readPlatform = () => root.dataset.platform === 'mobile' ? 'mobile' : 'desktop';

export function SiteTheme({ children, fill }: { children: ReactNode; fill?: boolean }) {
  const theme = useSyncExternalStore(subscribe, readTheme);
  const platform = useSyncExternalStore(subscribe, readPlatform);
  return <ThemeProvider fill={fill} theme={theme} platform={platform} overlayContainer={overlayRef}>{children}</ThemeProvider>;
}
