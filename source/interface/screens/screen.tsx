import { createContext, useContext, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Actions, Appearance, Preferences, Prompt, ViewState } from '../index.ts';
import type { Modal } from './navigation.tsx';
import type { openConfirmDialog } from './feedback.tsx';
import type { createWorkspaceView } from './workspace.tsx';
import { Stack, Surface } from '../ui.ts';
import { SiteTheme, siteOverlays } from '../site-theme.tsx';

interface Advanced {
  budgets: { minimal: number; low: number; medium: number; high: number };
  transport: string; cacheWarming: string; retryEnabled: boolean;
  maxRetries: number; baseDelayMs: number; httpIdleTimeoutMs: number;
}
export interface SettingsOptions {
  modal: Modal; actions: Actions; preferences: Preferences; catalog: ViewState['catalog'];
  workspaces: ReturnType<typeof createWorkspaceView>;
  advancedState: Advanced; advancedDefaults(): Advanced;
  confirm: typeof openConfirmDialog;
  openProjectPrompt(prompt: Prompt): void;
  confirmLogout(): void; showHistory(): void; syncCatalog(): void;
  syncAppearance(): void; syncProfile(): void; loadCatalog(): Promise<void>;
  changeAppearance(key: 'theme', value: Appearance['theme']): Promise<void>;
  avatarOperation(): 'upload' | 'remove' | undefined;
  changeAvatar(file: File | null): Promise<void>; notify(message: string): void;
}
interface Screen extends SettingsOptions {
  push(title: string, content: ReactNode): void;
  back(): Promise<boolean>;
  guard: { dirty: boolean };
  host: HTMLElement;
  refresh(): void;
}
const Context = createContext<Screen | null>(null);
export function useScreen() { return useContext(Context)!; }

// Keep each visited screen mounted while a child is visible. The site modal owns
// navigation, scroll position, focus restoration and discard confirmation.
export function mountScreens(host: HTMLElement, content: ReactNode, options: SettingsOptions) {
  const screens = new Set<() => void>();
  function refresh() { screens.forEach(render => render()); }
  function mount(target: HTMLElement, view: ReactNode, screen: Screen) {
    const root = createRoot(target);
    const render = () => root.render(
      <SiteTheme><Context value={{ ...screen }}>
        <Surface variant="base"><Stack gap="section">{view}</Stack></Surface>
      </Context></SiteTheme>,
    );
    screens.add(render);
    flushSync(render);
    return () => { screens.delete(render); root.unmount(); };
  }
  function push(title: string, view: ReactNode) {
    let dispose: () => void;
    const screen: Screen = { ...options, refresh, push, host, guard: { dirty: false }, back: () => page.back() };
    const page = options.modal.pushSubpage({
      title, refreshParent: false, isDirty: () => screen.guard.dirty,
      render(body) { screen.host = body; dispose = mount(body, view, screen); },
      onBack() { dispose(); },
    });
  }
  const unmount = mount(host, content, { ...options, refresh, push, host, guard: { dirty: false }, back: () => options.modal.select(null) });
  return { host, refresh, dispose: unmount };
}

// The navigation stack owns the lifetime of each independently mounted view.
export function mountView(host: HTMLElement, view: () => ReactNode, fill = false) {
  const root = createRoot(host);
  const refresh = () => root.render(<SiteTheme fill={fill}>{view()}</SiteTheme>);
  flushSync(refresh);
  return { refresh, dispose() { root.unmount(); } };
}

export function mountOverlay(view: () => ReactNode) {
  const host = document.createElement('div');
  siteOverlays.append(host);
  const mounted = mountView(host, view);
  return { refresh: mounted.refresh, dispose() { mounted.dispose(); host.remove(); } };
}
