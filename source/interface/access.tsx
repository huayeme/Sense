import { useState, type FormEvent, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Authenticate } from './index.ts';
import { Center, trackViewport } from './atoms/viewport.tsx';
import { Button } from './atoms/button.tsx';
import { Heading } from './atoms/heading.tsx';
import { Image } from './atoms/image.tsx';
import { Row, Stack } from './atoms/layout.tsx';
import { Spinner } from './atoms/spinner.tsx';
import { Status } from './atoms/status.tsx';
import { Text } from './atoms/text.tsx';
import { ThemeProvider } from './atoms/theme.tsx';
import { PasswordField } from './molecules/password-field.tsx';
import { SkeletonGroup } from './molecules/skeleton-group.tsx';
import { drawings } from './icons/desk.ts';
import { i18n } from './i18n/index.ts';

const text = i18n.access;
function Login({ setup, authenticate }: { setup: boolean; authenticate: Authenticate }) {
  const [busy, wait] = useState(false);
  const [error, report] = useState<{ name?: string; message: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    function fail(name: string, message: string) {
      report({ name, message });
      input(name).focus();
    }
    const password = input('password').value;
    const code = setup ? input('code').value.trim() : undefined;
    if (setup && !code) return fail('code', text.missingCode);
    if (!password) return fail('password', text.missingPassword);
    if (setup && !input('confirm').value) return fail('confirm', text.missingConfirm);
    if (setup && password !== input('confirm').value) return fail('confirm', text.mismatch);
    wait(true);
    report(undefined);
    try {
      const state = await authenticate(setup, { password, code }, () => form.reset());
      if (state.authenticated) return location.replace('./');
      report({ message: text.cookies });
    } catch (cause) {
      switch (cause instanceof Error ? cause.message : '') {
        case 'INVALID_CODE': return fail('code', text.invalidCode);
        case 'WEAK_PASSWORD': return fail('password', text.weakPassword);
        case 'INVALID_PASSWORD': return fail('password', text.invalidPassword);
        case 'STATE_CHANGED': return location.reload();
        case 'RATE_LIMIT': return report({ message: text.limited });
        default: report({ message: text.failed });
      }
    } finally { wait(false); }
  }
  function field(name: string, label: string, placeholder?: string) {
    const code = name === 'code';
    return <PasswordField name={name} id={'access-' + name} {...(setup ? { label } : { 'aria-label': label })}
      autoComplete={code ? 'one-time-code' : setup ? 'new-password' : 'current-password'} required readOnly={busy}
      placeholder={placeholder} toggleLabel={code ? text.showCode : i18n.ui.showPassword}
      error={error?.name === name ? error.message : undefined} onValueChange={() => report(undefined)} />;
  }
  return <form method="post" noValidate onSubmit={submit}>
    <Stack gap="lg">
      <Stack align="center"><Image src="/sense.svg" alt="" size="mark" loading="eager" /><Heading level={1}>{i18n.app.name}</Heading></Stack>
      {setup && field('code', text.code)}
      {field('password', setup ? text.setPassword : text.password, setup ? text.requirements : text.password)}
      {setup && field('confirm', text.confirm)}
      {error && !error.name && <Status tone="error">{error.message}</Status>}
      <Button type="submit" variant="primary" loading={busy}>{setup ? text.initialize : text.login}</Button>
    </Stack>
  </form>;
}

export function createAccess(app: HTMLElement) {
  trackViewport();
  let root: Root | undefined, overlay: Root | undefined, content: ReactNode;
  const host = document.createElement('div');
  function render() {
    const { senseTheme, platform } = document.documentElement.dataset;
    root?.render(<ThemeProvider fill theme={senseTheme === 'dark' ? 'dark' : 'light'} platform={platform === 'mobile' ? 'mobile' : 'desktop'}>
      <Center>{content}</Center>
    </ThemeProvider>);
  }
  const observer = new MutationObserver(render);
  function display(node: ReactNode) {
    content = node;
    root ??= createRoot(app);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sense-theme', 'data-platform'] });
    render();
  }
  return {
    startup() { display(<SkeletonGroup label={i18n.chat.loading} rows={['text', 'control', 'control']} />); },
    login(setup: boolean, authenticate: Authenticate) { display(<Login key={String(setup)} setup={setup} authenticate={authenticate} />); },
    exception(kind: keyof typeof drawings, recover: () => void) {
      const [title, detail] = i18n.recovery[kind];
      const action = kind === 'missing' ? i18n.recovery.back : kind === 'expired' ? i18n.recovery.login : i18n.chat.retry;
      display(<Stack align="center" gap="lg" role="alert">
        <Image src={drawings[kind]} alt="" /><Heading level={2}>{title}</Heading><Text variant="secondary">{detail}</Text>
        <Button variant="primary" onClick={recover}>{action}</Button>
      </Stack>);
    },
    shield(show: boolean, reconnect = false) {
      app.inert = show;
      if (!show) { overlay?.unmount(); overlay = undefined; host.remove(); return; }
      document.body.append(host);
      overlay ??= createRoot(host);
      flushSync(() => overlay!.render(<Center cover><Row justify="center" role="status">
        <Spinner aria-label={i18n.chat.loading} />{reconnect && <Text>{text.reconnecting}</Text>}
      </Row></Center>));
    },
    release() { observer.disconnect(); root?.unmount(); root = undefined; content = null; },
  };
}
