import { createContext, createRef, useContext, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Actions, Appearance, Preferences, Prompt, ViewState } from '../index.ts';
import type { SettingsNavigationOptions, Modal, openConfirmDialog, pickImage } from '../components/index.ts';
import type { createWorkspaceView } from './workspace.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, type ButtonProps, Row, SearchField, NavigationBar, SettingsNavigation, type SettingsEntry, Stack, Surface, ThemeProvider } from '../ui.ts';

interface Advanced {
  budgets: { minimal: number; low: number; medium: number; high: number };
  transport: string; cacheWarming: string; retryEnabled: boolean;
  maxRetries: number; baseDelayMs: number; httpIdleTimeoutMs: number;
}
export interface SettingsOptions {
  modal: Modal; actions: Actions; preferences: Preferences; catalog: ViewState['catalog'];
  workspaces: ReturnType<typeof createWorkspaceView>;
  advancedState: Advanced; advancedDefaults(): Advanced;
  confirm: typeof openConfirmDialog; pickImage: typeof pickImage;
  openProjectPrompt(prompt: Prompt): void;
  confirmLogout(): void; showHistory(): void; syncCatalog(): void;
  syncAppearance(): void; syncProfile(): void; loadCatalog(): Promise<void>;
  changeAppearance(key: 'theme', value: Appearance['theme']): Promise<void>;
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

export function themed(view: ReactNode, fill = false) {
  const { theme, platform } = document.documentElement.dataset;
  return <ThemeProvider fill={fill} theme={theme === 'dark' ? 'dark' : 'light'}
    platform={platform === 'mobile' ? 'mobile' : 'desktop'}>
    {view}
  </ThemeProvider>;
}

export function watchTheme(refresh: () => void) {
  const observer = new MutationObserver(refresh);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-platform'] });
  return () => observer.disconnect();
}

// The top bar inherits the document's theme. Keep native targets for drawer focus and popovers.
export function mountTopbarButton(host: HTMLElement, props: ButtonProps) {
  const root = createRoot(host);
  const ref = createRef<HTMLButtonElement>();
  function render(next: ButtonProps) {
    flushSync(() => root.render(<Button variant="ghost" {...next} ref={ref} />));
  }
  render(props);
  return { button: ref.current!, render };
}

export function mountSearchTrigger(host: HTMLElement, open: () => void) {
  mountTopbarButton(host, {
    icon: 'search', title: i18n.search.global, 'aria-label': i18n.search.global,
    'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Control+K Meta+K', onClick: open,
  });
}

export function mountSearchField(host: HTMLElement, title: string, placeholder: string, initialQuery: string,
  change: (value: string) => void, close: () => void) {
  const root = createRoot(host);
  let input: HTMLInputElement;
  const render = () => root.render(themed(
    <Row gap="xs">
      <Stack grow><SearchField ref={element => { if (element) input = element; }} aria-label={title}
        placeholder={placeholder} clearLabel={i18n.ui.clear} defaultValue={initialQuery} onValueChange={change} /></Stack>
      <Button variant="ghost" aria-label={i18n.ui.closeTitle(title)} onClick={close}>{i18n.chat.cancel}</Button>
    </Row>,
  ));
  flushSync(render);
  const stop = watchTheme(render);
  return { input: input!, dispose() { stop(); root.unmount(); } };
}

export function mountNavigation({ header, home, categories, select, back, close }: SettingsNavigationOptions) {
  const groups: SettingsEntry[][] = [];
  for (const category of categories) {
    if (!groups.length || category.startsGroup) groups.push([]);
    groups[groups.length - 1].push(category);
  }
  const directory = createRoot(home);
  const bar = createRoot(header);
  let current: string | undefined;
  const renderHome = () => directory.render(themed(
    <Surface variant="base"><SettingsNavigation groups={groups} current={current} onSelect={select} /></Surface>,
  ));
  let title = i18n.chat.systemSettings, canGoBack = false;
  const renderHeader = () => bar.render(themed(
    <NavigationBar title={title} back={canGoBack ? { label: i18n.ui.back, onClick: back } : undefined}
      close={{ label: i18n.ui.closeTitle(i18n.chat.systemSettings), onClick: close }} />,
  ));
  const stopWatching = watchTheme(() => { renderHome(); renderHeader(); });
  flushSync(renderHome);
  return {
    update(next: string, showBack: boolean, active?: string) {
      if (current !== active) { current = active; renderHome(); }
      title = next;
      canGoBack = showBack;
      flushSync(renderHeader);
    },
    dispose() { stopWatching(); directory.unmount(); bar.unmount(); },
  };
}

// Keep each visited screen mounted while a child is visible. The site modal owns
// navigation, scroll position, focus restoration and discard confirmation.
export function mountScreens(host: HTMLElement, content: ReactNode, options: SettingsOptions) {
  const screens = new Set<() => void>();
  function refresh() { screens.forEach(render => render()); }
  function mount(target: HTMLElement, view: ReactNode, screen: Screen) {
    const root = createRoot(target);
    const render = () => root.render(themed(
      <Context value={{ ...screen }}>
        <Surface variant="base"><Stack gap="section">{view}</Stack></Surface>
      </Context>,
    ));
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
  const stopWatching = watchTheme(refresh);
  return { host, refresh, dispose() { stopWatching(); unmount(); } };
}

// The navigation stack owns the lifetime of each independently mounted view.
export function mountView(host: HTMLElement, view: () => ReactNode, fill = false) {
  const root = createRoot(host);
  const refresh = () => root.render(themed(view(), fill));
  flushSync(refresh);
  const stop = watchTheme(refresh);
  return { refresh, dispose() { stop(); root.unmount(); } };
}
