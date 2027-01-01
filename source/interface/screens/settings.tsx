import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, Dialog, DirectoryRow, FilePicker, Input, NavigationRow, PasswordField, Row, SegmentedControl, Select,
  SettingRow, Spinner, Stack, Status, Surface, Switch, Text } from '../ui.ts';
import { ProvidersPage } from './providers.tsx';
import { mountScreens, useScreen, type SettingsOptions } from './screen.tsx';
import { setReadingMode } from '../preferences.ts';

const { settings: s, workspace: w, security, advanced } = i18n;

function CommitInput({ label, value, limit, required, min, commit, disabled }: {
  label: string; value: string; limit?: number; required?: string; min?: number; disabled?: boolean;
  commit(value: string): void | Promise<boolean>;
}) {
  const [text, setText] = useState(value);
  const [error, setError] = useState('');
  const numeric = min !== undefined;
  function save() {
    const next = text.trim();
    if (!next && required) return setError(required);
    if (numeric && (!/^\d+$/.test(next) || !Number.isSafeInteger(+next) || +next < min)) {
      return setError(min ? i18n.models.positiveInteger : advanced.nonNegativeInteger);
    }
    const result = numeric ? String(+next) : next;
    setText(result);
    if (result !== value) void commit(result);
  }
  return <SettingRow label={label} field={numeric ? 'number' : 'text'}>
    <Input aria-label={label} value={text} maxLength={limit} error={error} disabled={disabled} align={numeric ? 'end' : 'start'}
      inputMode={numeric ? 'numeric' : 'text'} onValueChange={next => { setText(next); setError(''); }}
      onBlur={save} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape' && text !== value) { event.preventDefault(); setText(value); setError(''); }
      }} />
  </SettingRow>;
}

function CopyInput({ label, value, copyLabel }: { label: string; value: string; copyLabel: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setState('idle');
    return () => { active.current = null; };
  }, [value]);
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    const token = Symbol();
    active.current = token;
    try {
      await navigator.clipboard.writeText(value);
      if (active.current === token) setState('copied');
    } catch {
      if (active.current !== token) return;
      setState('failed');
      input.current?.select();
    }
  }
  const icon = state === 'copied' ? 'check' : state === 'failed' ? 'alertCircle' : 'copy';
  const tip = state === 'copied' ? i18n.markdown.copied : state === 'failed' ? i18n.errors.copyFailed : copyLabel;
  return <SettingRow label={label} field="text">
    <Input ref={input} aria-label={label} value={value} readOnly endIcon={icon} endLabel={tip} onEndClick={() => void copy()} />
  </SettingRow>;
}

function User() {
  const { preferences, changeAvatar, syncProfile, confirm, notify, refresh } = useScreen();
  const { profile } = preferences;
  return <Surface variant="group">
    <div data-setting-key="avatar">
      <SettingRow label={s.avatar} compact>
        <Row wrap justify="end">
          <Avatar name={profile.displayName} src={profile.avatar ?? undefined} />
          <FilePicker label={s.changeAvatar} onFiles={([file]) => changeAvatar(file)}>
            {open => <Button onClick={() => open('image/*')}>{s.changeAvatar}</Button>}
          </FilePicker>
          {profile.avatar && <Button icon="trash" aria-label={s.removeAvatar} variant="destructive" onClick={() => confirm({
            title: s.avatarTitle, action: s.removeAvatar, tone: 'danger', failure: s.avatarFailed, onConfirm: () => changeAvatar(null),
          })} />}
        </Row>
      </SettingRow>
    </div>
    <div data-setting-key="displayName">
      <CommitInput label={s.displayName} value={profile.displayName} limit={128} required={s.emptyName} commit={async next => {
        const saving = preferences.update('profile', 'displayName', next);
        syncProfile();
        const ok = await saving;
        if (!ok) { syncProfile(); notify(s.saveFailed); }
        refresh();
        return ok;
      }} />
    </div>
  </Surface>;
}

function Appearance() {
  const { preferences: { appearance }, changeAppearance, refresh, syncAppearance } = useScreen();
  const options = [{ value: 'off', label: s.off }, { value: 'collapsed', label: s.collapsed },
    { value: 'expanded', label: s.expanded }] as const;
  return <Surface variant="group">
    <div data-setting-key="theme">
      <SegmentedControl label={s.theme} value={appearance.theme} options={[
        { value: 'system', label: s.system }, { value: 'light', label: s.light }, { value: 'dark', label: s.dark },
      ]} onValueChange={next => { void changeAppearance('theme', next).then(refresh); refresh(); }} />
    </div>
    {([['thinking', 'showThinking'], ['tools', 'toolDetails']] as const).map(([key, field]) => <div key={key} data-setting-key={field}>
      <SegmentedControl label={s[field]} options={options} value={appearance.reading?.[key] ?? 'expanded'}
        onValueChange={next => { setReadingMode(appearance, key, next); syncAppearance(); refresh(); }} />
    </div>)}
  </Surface>;
}

// Unimplemented workspace preferences are drafts for this view only, not grants of trust.
const workspaceDrafts = new WeakMap<SettingsOptions['workspaces']['current'], { name?: string; policy?: 'trust' | 'block' }>();
function Workspace() {
  const { workspaces, modal, actions, refresh, openProjectPrompt } = useScreen();
  const ws = workspaces.current;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  if (ws.status === 'loading') return <Spinner aria-label={i18n.chat.loading} />;
  if (ws.status === 'error') return <Button onClick={actions.retryWorkspace}>{i18n.recovery.sessions}</Button>;
  const draft = workspaceDrafts.get(ws) ?? {};
  function update(patch: typeof draft) { workspaceDrafts.set(ws, { ...draft, ...patch }); refresh(); }
  async function projectPrompt() {
    if (pending) return;
    setPending(true); setFailed(false);
    const current = modal.captureNavigation();
    try {
      const prompt = await actions.readPrompt('project');
      if (current()) openProjectPrompt(prompt);
    } catch { if (current()) setFailed(true); }
    finally { setPending(false); }
  }
  return <>
    <Stack><Text variant="secondary">{w.details}</Text>
      <Surface variant="group">
        <div data-setting-key="name"><CommitInput label={w.name} limit={80} value={draft.name ?? ws.name}
          required={w.nameRequired} commit={name => update({ name })} /></div>
        <div data-setting-key="directory"><CopyInput label={w.directory} value={ws.dir} copyLabel={w.copyDirectory} /></div>
        <div data-setting-key="chats"><SettingRow compact label={w.chats}><Text>{ws.sessions.length}</Text></SettingRow></div>
      </Surface>
    </Stack>
    <Stack><Text variant="secondary">{w.config}</Text>
      <Surface variant="group">
        <div data-setting-key="trustPolicy"><SegmentedControl label={w.trustPolicy} value={draft.policy ?? ws.policy}
          options={[{ value: 'trust', label: w.trusted }, { value: 'block', label: w.blocked }]}
          onValueChange={policy => update({ policy })} /></div>
        <DirectoryRow grouped settingKey="prompt" title={i18n.prompts.project} disabled={pending} onClick={projectPrompt}
          detail={failed ? <Status tone="error">{i18n.prompts.loadFailed}</Status> : undefined}
          trailing={pending ? <Spinner aria-label={i18n.chat.loading} /> : undefined} />
        <NavigationRow grouped settingKey="resources" label={w.extensions} onClick={() => workspaces.open('resources', modal)} />
        <NavigationRow grouped settingKey="mcp" label={i18n.mcp.title} onClick={() => workspaces.open('mcp', modal)} />
      </Surface>
    </Stack>
    <Stack><Text variant="secondary">{w.manage}</Text>
      <Surface variant="group"><NavigationRow grouped tone="danger" settingKey="switch" label={w.switchWorkspace} onClick={() => workspaces.open('switch', modal)} /></Surface>
    </Stack>
  </>;
}

function Security() {
  const { confirmLogout } = useScreen();
  const [changing, setChanging] = useState(false);
  const [old, setOld] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState('');
  const [error, setError] = useState<{ field?: 'next' | 'again'; message: string } | null>(null);
  const [duration, setDuration] = useState('7');
  function closeChange() {
    setChanging(false); setOld(''); setNext(''); setAgain(''); setError(null);
  }
  function submitChange() {
    setError(
      next.length < 8 ? { field: 'next', message: security.enterNew }
        : next !== again ? { field: 'again', message: security.invalidPassword }
        : { message: security.unavailable },
    );
  }
  return <>
    <Stack data-setting-key="change"><Text variant="secondary">{security.passwordSection}</Text>
      <Surface variant="group">
        <SettingRow compact label={security.password} description={security.passwordHint}>
          <Button variant="surface" onClick={() => setChanging(true)}>{security.change}</Button>
        </SettingRow>
      </Surface>
    </Stack>
    <Stack><Text variant="secondary">{security.sessions}</Text>
      <Surface variant="group">
        <div data-setting-key="duration"><SettingRow compact label={security.duration}>
          <Select aria-label={security.duration} value={duration} onValueChange={v => v && setDuration(v)}
            options={[7, 30, 90].map(n => ({ value: String(n), label: security.days(n) })).concat({ value: 'forever', label: security.forever })} />
        </SettingRow></div>
        <div data-setting-key="logout"><SettingRow compact label={security.current} description={security.logoutText}>
          <Button variant="destructive" onClick={confirmLogout}>{security.logout}</Button>
        </SettingRow></div>
      </Surface>
    </Stack>
    <Dialog open={changing} onOpenChange={open => { if (!open) closeChange(); }} title={security.change}
      closeLabel={i18n.chat.cancel} confirm={{ label: security.update, disabled: !old || !next || !again, onConfirm: submitChange }}>
      <form onSubmit={event => { event.preventDefault(); if (old && next && again) submitChange(); }}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && old && next && again) { event.preventDefault(); submitChange(); } }}>
        <Stack gap="md">
          <PasswordField label={security.oldPassword} value={old} onValueChange={setOld} autoComplete="current-password" toggleLabel={i18n.ui.showPassword} />
          <PasswordField label={security.newPassword} value={next} error={error?.field === 'next' ? error.message : undefined}
            onValueChange={v => { setNext(v); setError(null); }} placeholder={security.enterNew} autoComplete="new-password" toggleLabel={i18n.ui.showPassword} />
          <PasswordField label={security.confirm} value={again} error={error?.field === 'again' ? error.message : undefined}
            onValueChange={v => { setAgain(v); setError(null); }} autoComplete="new-password" toggleLabel={i18n.ui.showPassword} />
          {error && !error.field && <Status tone="error">{error.message}</Status>}
        </Stack>
      </form>
    </Dialog>
  </>;
}

function Advanced() {
  const { advancedState: state, advancedDefaults, refresh } = useScreen();
  const [generation, reset] = useState(0);
  const budgets = { minimal: s.minimal, low: i18n.chat.low, medium: i18n.chat.medium, high: i18n.chat.high };
  const retries = { maxRetries: s.retries, baseDelayMs: s.retryDelay, httpIdleTimeoutMs: s.idleTimeout };
  return <Stack key={generation} gap="section">
    <Stack data-setting-key="thinkingBudget"><Text variant="secondary">{s.thinkingBudget}</Text>
      <Surface variant="group">{(Object.keys(budgets) as (keyof typeof budgets)[]).map(key =>
        <div data-setting-key={key} key={key}><CommitInput label={budgets[key]} value={String(state.budgets[key])} min={1}
          commit={v => { state.budgets[key] = +v; refresh(); }} /></div>)}</Surface>
    </Stack>
    <Stack data-setting-key="connection"><Text variant="secondary">{s.connection}</Text>
      <Surface variant="group">
        <div data-setting-key="transport"><SegmentedControl label={s.transport} value={state.transport}
          options={[{ value: 'auto', label: i18n.chat.auto }, { value: 'sse', label: advanced.sse }, { value: 'websocket', label: advanced.webSocket }]}
          onValueChange={value => { state.transport = value; refresh(); }} /></div>
        <div data-setting-key="warmup"><SegmentedControl label={s.warmup} value={state.cacheWarming}
          options={[{ value: 'off', label: s.off }, { value: 'streaming', label: advanced.stream }, { value: 'idle', label: advanced.idle }]}
          onValueChange={value => { state.cacheWarming = value; refresh(); }} /></div>
      </Surface>
    </Stack>
    <Stack data-setting-key="retryTimeout"><Text variant="secondary">{s.retryTimeout}</Text>
      <Surface variant="group">
        <div data-setting-key="autoRetry"><SettingRow compact label={s.autoRetry}>
          <Switch aria-label={s.autoRetry} checked={state.retryEnabled} onCheckedChange={v => { state.retryEnabled = v; refresh(); }} />
        </SettingRow></div>
        {(Object.keys(retries) as (keyof typeof retries)[]).map(key =>
          <div data-setting-key={key} key={key}><CommitInput label={retries[key]} value={String(state[key])} min={0}
            disabled={!state.retryEnabled && key !== 'httpIdleTimeoutMs'} commit={v => { state[key] = +v; refresh(); }} /></div>)}
      </Surface>
    </Stack>
    <Row justify="end">
      <Button variant="destructive" onClick={() => { Object.assign(state, advancedDefaults()); reset(generation + 1); }}>{advanced.reset}</Button>
    </Row>
  </Stack>;
}

function Privacy() {
  const { showHistory, notify } = useScreen();
  return <Surface variant="group">
    <NavigationRow grouped settingKey="archive" label={s.archived} onClick={showHistory} />
    <NavigationRow grouped settingKey="import" label={s.importChat} onClick={() => notify(i18n.unsupported.action(s.importChat))} />
  </Surface>;
}

export function mountSettings(host: HTMLElement, id: string, options: SettingsOptions) {
  const pages = { user: User, appearance: Appearance, models: ProvidersPage, workspace: Workspace,
    privacy: Privacy, security: Security, advanced: Advanced };
  const Page = pages[id as keyof typeof pages];
  return mountScreens(host, <Page />, options);
}
