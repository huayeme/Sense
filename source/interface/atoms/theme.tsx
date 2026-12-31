import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import './styles/design-tokens.css';
import styles from './styles/theme.module.css';

export interface ThemeProviderProps {
  theme: 'light' | 'dark';
  platform: 'desktop' | 'mobile';
  children: ReactNode;
}

const PortalContainer = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function ThemeProvider({ theme, platform, children }: ThemeProviderProps) {
  const container = useRef<HTMLDivElement>(null);
  const [delay, setDelay] = useState<number>();
  useLayoutEffect(() => {
    if (!container.current) return;
    const time = getComputedStyle(container.current).getPropertyValue('--sense-delay-intent').trim();
    if (time) setDelay(parseFloat(time) * (time.endsWith('ms') ? 1 : 1000));
  }, [theme, platform]);
  return (
    <div data-sense-theme={theme} data-platform={platform}>
      <PortalContainer value={container}>
        <Tooltip.Provider delay={delay}>
          <div className={styles.content}>{children}</div>
        </Tooltip.Provider>
      </PortalContainer>
      <div ref={container} />
    </div>
  );
}

export function usePortalContainer() {
  const container = useContext(PortalContainer);
  if (!container) throw new Error('Missing ThemeProvider');
  return container;
}
