import { useState, type FormEvent, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Authenticate, SessionState } from './index.ts';
import { Center, trackViewport } from './atoms/viewport.tsx';
import { Button } from './atoms/button.tsx';
import { Heading } from './atoms/heading.tsx';
import { Image } from './atoms/image.tsx';
import { Row, Stack } from './atoms/layout.tsx';
import { Spinner } from './atoms/spinner.tsx';
import { Status } from './atoms/status.tsx';
import { Text } from './atoms/text.tsx';
import { SiteTheme, siteOverlays } from './site-theme.tsx';
import { PasswordField } from './molecules/password-field.tsx';
import { SkeletonGroup } from './molecules/skeleton-group.tsx';
import { drawings } from './icons/desk.ts';
import { i18n } from './i18n/index.ts';

const text = i18n.access;
type LoginPhase = { kind: 'editing' | 'submitting' } | { kind: 'checking'; masks: Record<string, string> }
  | { kind: 'recover'; message: string };
interface LoginProps {
  setup: boolean; authenticate: Authenticate; check(): Promise<SessionState>; navigate(path?: string): void;
}
function Login({ setup, authenticate, check, navigate }: LoginProps) {
  const [phase, setPhase] = useState<LoginPhase>({ kind: 'editing' });
  const busy = phase.kind !== 'editing';
  const [error, report] = useState<{ name?: string; message: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    function fail(name: string, message: string) {
      setPhase({ kind: 'editing' });
      report({ name, message });
      input(name).focus();
    }
    const password = input('password').value;
    const code = setup ? input('code').value.trim() : undefined;
    if (setup && !code) return fail('code', text.missingCode);
    if (!password) return fail('password', text.missingPassword);
    if (setup && !input('confirm').value) return fail('confirm', text.missingConfirm);
    if (setup && password !== input('confirm').value) return fail('confirm', text.mismatch);
    setPhase({ kind: 'submitting' });
    report(undefined);
    let result;
    try {
      result = await authenticate(setup, { password, code });
    } catch (cause) {
      if (!form.isConnected) return;
      const reason = cause instanceof Error ? cause.message : '';
      switch (reason) {
        case 'INVALID_CODE': return fail('code', text.invalidCode);
        case 'WEAK_PASSWORD': return fail('password', text.weakPassword);
        case 'INVALID_PASSWORD': return fail('password', text.invalidPassword);
        default:
          setPhase({ kind: 'editing' });
          return report({ message: reason === 'RATE_LIMIT' ? text.limited : text.failed });
      }
    }
    if (!form.isConnected) return;
    // Retain only the visual mask during handoff, not a reusable credential.
    const masks = Object.fromEntries(Array.from(form.querySelectorAll('input'), field =>
      [field.name, '•'.repeat(Math.min(field.value.length, 128))]));
    form.reset();
    flushSync(() => setPhase({ kind: 'checking', masks }));
    if (result === 'changed') return navigate();
    const state = await check().catch(() => null);
    if (!form.isConnected) return;
    if (state?.authenticated) return navigate('./');
    if (state && state.setupRequired !== setup) return navigate();
    setPhase({ kind: 'recover', message: state && result === 'accepted' ? text.cookies : text.unconfirmed });
  }
  function field(name: string, label: string, placeholder?: string) {
    const code = name === 'code';
    return <PasswordField size="md" name={name} id={'access-' + name} {...(setup ? { label } : { 'aria-label': label })}
      autoComplete={code ? 'one-time-code' : setup ? 'new-password' : 'current-password'} required readOnly={busy}
      placeholder={phase.kind === 'checking' ? phase.masks[name] : placeholder}
      toggleLabel={code ? text.showCode : i18n.ui.showPassword}
      error={error?.name === name ? error.message : undefined} onValueChange={() => report(undefined)} />;
  }
  return <form method="post" noValidate onSubmit={submit}>
    <Stack gap="xl">
      <Stack align="center" gap="md"><Image src="/sense.svg" alt="" size="mark" loading="eager" /><Heading level={1} variant="display">{i18n.app.name}</Heading></Stack>
      {phase.kind === 'recover' ? <Stack gap="lg">
        <Status tone="error">{phase.message}</Status>
        <NavigationAction label={text.retry} onClick={() => navigate()} />
      </Stack> : <Stack gap="lg">
        {setup && field('code', text.code)}
        {field('password', setup ? text.setPassword : text.password, setup ? text.requirements : text.passwordPlaceholder)}
        {setup && field('confirm', text.confirm)}
        {error && !error.name && <Status tone="error">{error.message}</Status>}
        <Button type="submit" size="md" variant="primary" loading={busy}>{setup ? text.initialize : text.login}</Button>
      </Stack>}
    </Stack>
  </form>;
}

function NavigationAction({ label, onClick }: { label: string; onClick(): void }) {
  const [leaving, setLeaving] = useState(false);
  return <Button variant="primary" loading={leaving} onClick={() => { setLeaving(true); onClick(); }}>{label}</Button>;
}

export function createAccess(app: HTMLElement) {
  trackViewport();
  let root: Root | undefined, overlay: Root | undefined;
  const host = document.createElement('div');
  let restoreFocus: HTMLElement | null = null;
  // Inert roots do not stop document-level shortcuts (including dialog Escape).
  function shieldKeys(event: KeyboardEvent) {
    if (!(event.target instanceof Node && host.contains(event.target))) event.stopPropagation();
  }
  function display(content: ReactNode) {
    root ??= createRoot(app);
    root.render(<SiteTheme fill><Center>{content}</Center></SiteTheme>);
  }
  // Navigating is a handoff, not a completed action. Only the browser can
  // commit it. On cancellation or a long wait offer a safe GET, never a POST.
  let crossing: AbortController | undefined;
  function navigate(path?: string) {
    if (crossing) return;
    const controller = crossing = new AbortController();
    const { signal } = controller;
    function finish() {
      controller.abort();
      crossing = undefined;
    }
    function recover() {
      finish();
      showShield(<Stack gap="lg" align="center">
        <Status tone="error">{text.notOpened}</Status>
        <NavigationAction label={text.retry} onClick={() => { showShield(); navigate(path); }} />
      </Stack>);
    }
    const timer = setTimeout(recover, 15000);
    signal.addEventListener('abort', () => clearTimeout(timer));
    window.addEventListener('pagehide', finish, { signal });
    window.navigation?.addEventListener('navigateerror', recover, { signal });
    try { if (path) location.replace(path); else location.reload(); }
    catch { recover(); }
  }
  function showShield(content?: ReactNode) {
    if (!overlay && document.activeElement instanceof HTMLElement && siteOverlays.contains(document.activeElement)) {
      restoreFocus = document.activeElement;
    }
    app.inert = siteOverlays.inert = true;
    window.addEventListener('keydown', shieldKeys, true);
    if (!host.isConnected) document.body.append(host);
    overlay ??= createRoot(host);
    flushSync(() => overlay!.render(<SiteTheme fill><Center cover>{content ?? <Row justify="center" role="status">
      <Spinner aria-label={i18n.chat.loading} />
    </Row>}</Center></SiteTheme>));
  }
  return {
    navigate,
    leave(path: string) {
      showShield();
      restoreFocus = null;
      document.body.replaceChildren(host);
      navigate(path);
    },
    startup() { display(<SkeletonGroup label={i18n.chat.loading} rows={['text', 'control', 'control']} />); },
    login(setup: boolean, authenticate: Authenticate, check: LoginProps['check']) {
      display(<Login key={String(setup)} setup={setup} authenticate={authenticate} check={check} navigate={navigate} />);
    },
    exception(kind: keyof typeof drawings, recover: () => void) {
      const [title, detail] = i18n.recovery[kind];
      const action = kind === 'missing' ? i18n.recovery.back : kind === 'expired' ? i18n.recovery.login : i18n.chat.retry;
      display(<Stack align="center" gap="lg" role="alert">
        <Image src={drawings[kind]} alt="" /><Heading level={2}>{title}</Heading><Text variant="secondary">{detail}</Text>
        <NavigationAction label={action} onClick={recover} />
      </Stack>);
    },
    shield(show: boolean, reconnect = false) {
      if (show) return showShield(reconnect ? <Row justify="center" role="status">
        <Spinner aria-label={i18n.chat.loading} /><Text>{text.reconnecting}</Text>
      </Row> : undefined);
      if (crossing || !app.isConnected) return;
      app.inert = siteOverlays.inert = false;
      window.removeEventListener('keydown', shieldKeys, true);
      overlay?.unmount(); overlay = undefined; host.remove();
      if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
      restoreFocus = null;
    },
    release() { root?.unmount(); root = undefined; },
  };
}
