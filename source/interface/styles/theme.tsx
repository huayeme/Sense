import { createContext, useContext, useRef, type ReactNode, type RefObject } from 'react';
import './design-tokens.css';
import styles from './theme.module.css';

export interface ThemeProviderProps {
  theme: 'light' | 'dark';
  platform: 'desktop' | 'mobile';
  children: ReactNode;
}

const PortalContainer = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function ThemeProvider({ theme, platform, children }: ThemeProviderProps) {
  const container = useRef<HTMLDivElement>(null);
  return (
    <div data-sense-theme={theme} data-platform={platform}>
      <PortalContainer value={container}>
        <div className={styles.content}>{children}</div>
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
