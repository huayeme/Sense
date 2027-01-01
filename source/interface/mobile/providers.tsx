import { useEffect, useRef, useState } from 'react';
import type { AuthMethod, LoginEvent, Provider } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { loginChoice, loginField, loginNotice } from '../features/login-copy.ts';
import { Button, CopyButton, DirectoryRow, EmptyState, Grid, Heading, Icon, Input, NavigationRow,
  PasswordField, ProviderIcon, Row, SearchField, Spinner, Stack, Status, Surface, Text } from '../ui.ts';
import { useScreen } from './screen.tsx';
import { CustomProvider, ModelList, Logo } from './models.tsx';

const { providers: p, login: l, custom: c, mobile: m } = i18n;
const keyLabels: Record<string, string> = {
  'amazon-bedrock': i18n.settings.awsCredentials, 'google-vertex': i18n.settings.googleCredentials,
  'github-copilot': p.token, huggingface: p.token,
};
const accounts: Record<string, string> = {
  openai: 'ChatGPT', 'openai-codex': 'ChatGPT', 'github-copilot': 'GitHub', 'google-ai-ultra': 'Google',
  'kimi-coding': 'Kimi Code', meta: 'Meta', openrouter: 'OpenRouter', radius: 'Radius', xai: 'SuperGrok / X Premium',
};
function methodLabel(provider: Provider, method: Provider['connection']) {
  if (method === 'local') return p.localConnection;
  if (method === 'oauth') return p.oauthLabel;
  return keyLabels[provider.id] ?? p.apiKey;
}
function description(provider: Provider) {
  if (provider.connected) return methodLabel(provider, provider.connection ?? provider.authMode);
  return provider.supports.map(method => methodLabel(provider, method)).join(i18n.ui.listSeparator) ||
    (provider.custom ? p.apiKey : p.noConnectionMethod);
}

export function ProviderDirectory() {
  const { catalog, push, loadCatalog } = useScreen();
  const [query, setQuery] = useState('');
  if (catalog.status === 'loading') return <Spinner aria-label={c.loading} />;
  if (catalog.status === 'error') return <Button onClick={loadCatalog}>{i18n.recovery.models}</Button>;
  const term = query.trim().toLowerCase();
  const matches = (entry: { name: string; id: string }) => `${entry.name} ${entry.id}`.toLowerCase().includes(term);
  const visible = catalog.providers.filter(entry => matches(entry) || entry.models.some(matches));
  const grouped = catalog.providers.some(entry => entry.connected);
  const add = m.custom.includes(term) || p.apiKey.toLowerCase().includes(term);
  return <>
    <SearchField aria-label={p.searchCatalog} placeholder={p.searchCatalog} clearLabel={i18n.ui.clear} value={query} onValueChange={setQuery} />
    {catalog.refreshFailed && <Button onClick={loadCatalog}>{c.reload}</Button>}
    {[true, false].map(connected => {
      const entries = visible.filter(entry => !!entry.connected === connected);
      const offerCustom = !connected && add;
      if (!entries.length && !offerCustom) return null;
      const title = connected ? p.statusOnline : p.statusOffline;
      return <Stack key={title}>
        {grouped && <Text variant="secondary">{m.group(title, entries.length)}</Text>}
        <Surface variant="group">
          {entries.map(entry => <DirectoryRow key={entry.id} leading={<Logo provider={entry.id} />} title={entry.name}
            detail={<Text variant="caption">{description(entry)}</Text>} onClick={() => push(entry.custom ? entry.name : p.connection,
              entry.custom ? <CustomProvider id={entry.id} /> : <ProviderPage id={entry.id} />)} />)}
          {offerCustom && <DirectoryRow leading={<Icon name="server" />} settingKey="custom" title={m.custom} detail={<Text variant="caption">{p.apiKey}</Text>}
            disabled={catalog.readOnly} onClick={() => push(m.custom, <CustomProvider />)} />}
        </Surface>
      </Stack>;
    })}
    {!visible.length && !add && <EmptyState title={c.noMatches} />}
  </>;
}

function Identity({ provider }: { provider: Provider }) {
  return <Stack align="center" gap="md"><ProviderIcon provider={provider.id} size="xl" /><Heading level={3}>{provider.name}</Heading></Stack>;
}

function ProviderPage({ id }: { id: string }) {
  const { catalog, actions, push, confirm, refresh, syncCatalog, loadCatalog } = useScreen();
  const provider = catalog.providers.find(entry => entry.id === id);
  if (!provider) return <EmptyState title={c.noMatches} />;
  const current = provider.connected ? provider.connection ?? provider.authMode ?? provider.supports[0] : undefined;
  const oauth = current === 'oauth';
  const remaining = provider.supports.filter(method => method !== current);
  const account = id === 'anthropic' ? l.claude : l.signIn(accounts[id] || provider.name);
  const key = methodLabel(provider, 'apikey');
  const remove = oauth ? m.signOut : m.deleteKey;
  const revoke = p.removal(provider.name, current, key);
  function login(method: AuthMethod) {
    push(method === 'oauth' ? p.oauthAccount : key, <Login id={id} method={method} />);
  }
  return <>
    <Identity provider={provider} />
    {catalog.refreshFailed && <Button onClick={loadCatalog}>{i18n.recovery.models}</Button>}
    {current && <Stack gap="md">
      <Surface variant="group">
        {oauth ? <>
          <Row justify="between"><Text>{p.authMethod}</Text><Text variant="secondary">{p.oauthLabel}</Text></Row>
          <Row justify="between" wrap><Text>{l.link}</Text><Text variant="secondary">{provider.authorization?.url || i18n.ui.missing}</Text></Row>
          <Row justify="between" wrap><Text>{c.endpoint}</Text><Text variant="secondary">{provider.baseUrl || i18n.ui.missing}</Text></Row>
          <Row justify="between" wrap><Text>{m.expires}</Text><Text variant="secondary">{provider.authorization?.expires
            ? new Date(provider.authorization.expires).toLocaleString(i18n.app.locale) : i18n.ui.missing}</Text></Row>
        </> : <Row justify="center"><Text>{current === 'local' ? p.localConnection : m.keyConnected}</Text></Row>}
      </Surface>
      <Grid>
        <Button disabled={catalog.readOnly || !provider.supports.includes(oauth ? 'oauth' : 'apikey')}
          onClick={() => login(oauth ? 'oauth' : 'apikey')}>{oauth ? m.reauthorize : m.changeKey}</Button>
        <Button variant="destructive" disabled={catalog.readOnly || !provider.removable} onClick={() => confirm({
          ...revoke, action: remove, tone: 'danger', failure: p.removeFailed,
          async onConfirm() { await actions.logout(id); syncCatalog(); refresh(); },
        })}>{remove}</Button>
      </Grid>
    </Stack>}
    {!!remaining.length && <Surface variant="group">
      {remaining.map(method => <NavigationRow key={method} icon={method === 'oauth' ? 'user' : 'key'}
        label={method === 'oauth' ? account : key === p.apiKey ? m.keyLogin : key}
        disabled={catalog.readOnly} onClick={() => login(method)} />)}
    </Surface>}
    {catalog.readOnly && <Status>{c.readOnly}</Status>}
    {!current && !remaining.length && <Status>{p.noConnectionMethod}</Status>}
    <Surface variant="group"><NavigationRow icon="cpu" label={c.list} onClick={() => push(c.list, <ModelList id={id} />)} /></Surface>
  </>;
}

type Prompt = Extract<LoginEvent, { type: 'prompt' }>;
type Notice = Extract<LoginEvent, { type: 'notice' }>;
function Login({ id, method }: { id: string; method: AuthMethod }) {
  const { catalog, actions, back, loadCatalog } = useScreen();
  const provider = catalog.providers.find(item => item.id === id);
  const oauth = method === 'oauth';
  // Simple key forms do not start a timed login until the user connects.
  const simpleKey = !oauth && !['amazon-bedrock', 'google-vertex'].includes(id);
  const key = useRef('');
  const [step, setStep] = useState<Prompt>();
  const [value, setValue] = useState('');
  const [notices, setNotices] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  const [attempt, restart] = useState(0);
  const active = useRef<AbortController | null>(null);
  const pending = useRef<Prompt | null>(null);
  const remembered = useRef(new Map<string, string>());
  useEffect(() => {
    if (simpleKey && !attempt) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    pending.current = null;
    setStep(undefined); setNotices([]); setValue(''); setError('');
    void actions.login(id, method, signal, event => {
      if (signal.aborted) return;
      if (event.type === 'prompt') {
        if (event.secret && key.current) {
          const value = key.current;
          key.current = '';
          void actions.answer(event.id, value, signal).catch(() => {
            if (!signal.aborted && !pending.current) {
              controller.abort(); setError(l.submitFailed);
            }
          });
          return;
        }
        pending.current = event;
        setStep(event);
        setValue(!oauth && !event.secret ? remembered.current.get(event.label) ?? '' : '');
      }
      if (event.type === 'notice') setNotices(old => [...old.filter(n => n.url || n.code), event]);
    }).then(async () => {
      if (signal.aborted) return;
      await loadCatalog();
      if (!signal.aborted) await back();
    }).catch(() => {
      if (signal.aborted) return;
      setNotices([]);
      key.current = '';
      const interrupted = pending.current;
      if (!interrupted || oauth || interrupted.secret) setValue('');
      if (interrupted?.choices) setStep(undefined);
      setError(provider?.connected && provider.authMode !== method
        ? p.switchMethod(provider.authMode === 'oauth' ? m.signOut : m.deleteKey)
        : interrupted ? oauth ? l.interruptedAuth : l.interrupted : oauth ? l.failed : l.credentialsFailed);
    });
    return () => controller.abort();
  }, [id, method, attempt, simpleKey]);
  async function submit(answer: string) {
    const controller = active.current;
    if (!controller || !step || controller.signal.aborted || pending.current !== step || error) return;
    if (!oauth && !step.secret && !step.choices) remembered.current.set(step.label, answer);
    pending.current = null;
    setValue(''); setStep(undefined);
    try { await actions.answer(step.id, answer, controller.signal); }
    catch {
      if (controller.signal.aborted || pending.current) return;
      controller.abort(); setNotices([]); setError(l.submitFailed);
    }
  }
  if (!provider) return <EmptyState title={c.noMatches} />;
  if (simpleKey && (!attempt || error)) {
    const label = methodLabel(provider, method);
    function connect() {
      if (!value.trim()) return;
      key.current = value.trim(); setValue(''); setError(''); restart(attempt + 1);
    }
    return <>
      <Identity provider={provider} />
      <form onSubmit={event => { event.preventDefault(); connect(); }}>
        <Stack gap="lg">
          <PasswordField aria-label={label} placeholder={label} toggleLabel={i18n.ui.showPassword} autoComplete="off"
            value={value} onValueChange={setValue} />
          {error && <Status tone="error">{error}</Status>}
          <Button type="submit" large variant="primary" disabled={!value.trim()}>{p.connect}</Button>
        </Stack>
      </form>
    </>;
  }
  const field = step && !step.choices ? loginField(step) : undefined;
  const label = !oauth && step?.secret ? methodLabel(provider, method) : field?.label;
  return <>
    <Identity provider={provider} />
    {step?.choices ? <Surface variant="group">{step.choices.map(choice => {
        const display = loginChoice(id, choice);
        return <DirectoryRow key={choice.id} leading={<Icon name={display.icon as import('../ui.ts').IconName} />}
          title={display.label} detail={display.description} onClick={() => submit(choice.id)} />;
      })}</Surface> : <>
        {notices.map((notice, index) => {
          const copy = loginNotice(notice);
          if (!copy.note && !notice.code && (step || !copy.status)) return null;
          return <Stack key={index}>
            {copy.note && <Status>{copy.note}</Status>}
            {!step && copy.status && <Status>{copy.status}</Status>}
            {notice.code && <Row justify="between"><Text>{notice.code}</Text><CopyButton text={notice.code} copyLabel={l.copy}
              copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} /></Row>}
          </Stack>;
        })}
        {field && label && (field.confirmOnly ? <Status>{label}</Status> : step?.secret && !oauth ?
          <PasswordField disabled={!!error} aria-label={label} placeholder={label} toggleLabel={i18n.ui.showPassword} autoComplete="off" value={value} onValueChange={setValue} /> :
          <Input disabled={!!error && (oauth || step?.secret)} aria-label={label} placeholder={field.hint || label} autoComplete="off" value={value} onValueChange={setValue}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && value.trim()) void submit(value); }} />)}
        <Stack gap="md">
          {notices.map((notice, index) => {
            const url = notice.url;
            if (!url || !URL.canParse(url) || new URL(url).protocol !== 'https:') return null;
            return <Button key={index} large icon="externalLink" onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>
              {loginNotice(notice).link ?? l.open}</Button>;
          })}
          {error ? <>
            <Status tone="error">{error}</Status>
            <Button large onClick={() => {
              if (step && !step.secret && !oauth) remembered.current.set(step.label, value);
              restart(attempt + 1);
            }}>{oauth ? i18n.recovery.authorize : l.reconnect}</Button>
          </> : step ? <Button large variant="primary" disabled={!field?.confirmOnly && !!step.secret && !value.trim()}
            onClick={() => submit(value)}>{oauth ? l.done : step.secret ? p.connect : l.continue}</Button>
            : <Row justify="center"><Spinner aria-label={l.waiting} /></Row>}
        </Stack>
      </>}
  </>;
}
