import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import './styles/design-tokens.css';
import styles from './styles/theme.module.css';

export interface ThemeProviderProps {
  theme: 'light' | 'dark';
  platform: 'desktop' | 'mobile';
  children: ReactNode;
  fill?: boolean;
}

interface PortalSettings {
  container: RefObject<HTMLDivElement | null>;
  anchorGap?: number;
  delay?: number;
}

const PlatformContext = createContext<ThemeProviderProps['platform']>('desktop');
const PortalContext = createContext<PortalSettings | null>(null);

export function usePlatform() {
  return useContext(PlatformContext);
}

export function ThemeProvider({ theme, platform, children, fill }: ThemeProviderProps) {
  const container = useRef<HTMLDivElement>(null);
  const [portal, setPortal] = useState<PortalSettings>({ container });
  useLayoutEffect(() => {
    if (!container.current) return;
    const tokens = getComputedStyle(container.current);
    const time = tokens.getPropertyValue('--sense-delay-intent').trim();
    setPortal({
      container,
      anchorGap: parseFloat(tokens.getPropertyValue('--sense-target-gap')),
      delay: time ? parseFloat(time) * (time.endsWith('ms') ? 1 : 1000) : undefined,
    });
  }, [theme, platform]);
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

export function usePortalContainer() {
  return usePortalSettings().container;
}
