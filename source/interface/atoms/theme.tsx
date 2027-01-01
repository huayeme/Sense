import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import './icons.css';
import styles from './styles/theme.module.css';

export interface ThemeProviderProps {
  theme: 'light' | 'dark';
  platform: 'desktop' | 'mobile';
  children: ReactNode;
  fill?: boolean;
  overlayContainer?: RefObject<HTMLDivElement | null>;
}

interface PortalSettings {
  container: RefObject<HTMLDivElement | null>;
  overlayContainer?: ThemeProviderProps['overlayContainer'];
  anchorGap?: number;
  delay?: number;
}

const PlatformContext = createContext<ThemeProviderProps['platform']>('desktop');
const PortalContext = createContext<PortalSettings | null>(null);

export function usePlatform() {
  return useContext(PlatformContext);
}

export function ThemeProvider({ theme, platform, children, fill, overlayContainer }: ThemeProviderProps) {
  const container = useRef<HTMLDivElement>(null);
  const [portal, setPortal] = useState<PortalSettings>({ container, overlayContainer });
  useLayoutEffect(() => {
    if (!container.current) return;
    const tokens = getComputedStyle(container.current);
    const time = tokens.getPropertyValue('--sense-delay-intent').trim();
    setPortal({
      container, overlayContainer,
      anchorGap: parseFloat(tokens.getPropertyValue('--sense-target-gap')),
      delay: time ? parseFloat(time) * (time.endsWith('ms') ? 1 : 1000) : undefined,
    });
  }, [theme, platform, overlayContainer]);
  return (
    <div data-sense-theme={theme} data-platform={platform} className={fill ? styles.fill : undefined}>
      <PlatformContext value={platform}>
        <PortalContext value={portal}>
          <Tooltip.Provider delay={portal.delay}>
            <div className={styles.content}>{children}</div>
          </Tooltip.Provider>
        </PortalContext>
      </PlatformContext>
      <div ref={container} />
    </div>
  );
}

export function usePortalSettings() {
  const portal = useContext(PortalContext);
  if (!portal) throw new Error('Missing ThemeProvider');
  return portal;
}

// Anchored popups use the local container. Modals and notices can escape a
// masked or inert subtree without changing standalone ThemeProvider behavior.
export function usePortalContainer() {
  const { overlayContainer, container } = usePortalSettings();
  return overlayContainer ?? container;
}
