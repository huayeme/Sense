import { createContext, useContext, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Actions, AppearanceChange, Preferences, Prompt, ViewState } from '../index.ts';
import type { FormGuard, Modal } from './navigation.tsx';
import type { openConfirmDialog } from './feedback.tsx';
import type { createWorkspaceView } from './workspace.tsx';
import { Stack, Surface } from '../ui.ts';
import { SiteTheme, siteOverlays } from '../site-theme.tsx';

export interface SettingsOptions {
  modal: Modal; actions: Actions; preferences: Preferences; catalog: ViewState['catalog'];
  workspaces: ReturnType<typeof createWorkspaceView>;
  confirm: typeof openConfirmDialog;
  openPrompt(scope: 'system' | 'project', prompt: Prompt): void;
  confirmLogout(): void; showHistory(): void; syncCatalog(): void;
  syncProfile(): void; loadCatalog(): Promise<void>;
  changeAppearance(...change: AppearanceChange): Promise<void>;
  avatarOperation(): 'upload' | 'remove' | undefined;
  changeAvatar(file: File | null): Promise<void>;
  preferenceError(key: AppearanceChange[0] | 'avatar'): string | undefined;
}
interface Screen extends SettingsOptions {
  push(title: string, content: ReactNode): void;
  back(): Promise<boolean>;
  guard: FormGuard;
  refresh(): void;
}
const Context = createContext<Screen | null>(null);
export function useScreen() { return useContext(Context)!; }

// Independent edits must not clear another field's failure.
export function useFieldErrors() {
  const [errors, set] = useState(new Map<string, string>());
  function report(key: string, message?: string) {
    set(previous => {
      if (previous.get(key) === message) return previous;
      const next = new Map(previous);
      if (message) next.set(key, message);
      else next.delete(key);
      return next;
    });
  }
  return { get: (key: string) => errors.get(key), report, clear: () => set(new Map()) };
}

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
    const screen: Screen = { ...options, refresh, push, guard: { dirty: false }, back: () => page.back() };
    const page = options.modal.pushSubpage({
      title, refreshParent: false, guard: screen.guard,
      render(body) { dispose = mount(body, view, screen); },
      onBack() { dispose(); },
    });
  }
  const unmount = mount(host, content, { ...options, refresh, push, guard: options.modal.categoryGuard, back: () => options.modal.select(null) });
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
