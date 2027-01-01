import { useState } from 'react';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, CopyButton, DirectoryRow, Input, NavigationRow, PasswordField, Row, SegmentedControl, Select,
  SettingRow, Spinner, Stack, Status, Surface, Switch, Text } from '../ui.ts';
import { ProvidersPage } from './providers.tsx';
import { mountScreens, useScreen, type SettingsOptions } from './screen.tsx';
import { setReadingMode } from '../preferences.ts';

export { createWorkspaceView } from './workspace.tsx';
export { openHistory } from './history.tsx';
export { openPromptPage, openSessionSettings } from './prompts.tsx';
export { mountMessages, mountQuestionEditor } from './messages.tsx';
export { mountChatSidebar, createComposer, createDraftFiles } from './chat.tsx';
export { mountNavigation, mountTopbarButton, mountSearchTrigger, mountSearchField } from './screen.tsx';

const { settings: s, mobile: m, workspace: w, security, advanced } = i18n;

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
    <Input aria-label={label} value={text} maxLength={limit} error={error} disabled={disabled} align="end"
      inputMode={numeric ? 'numeric' : 'text'} onValueChange={next => { setText(next); setError(''); }}
      onBlur={save} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape' && text !== value) { event.preventDefault(); setText(value); setError(''); }
      }} />
  </SettingRow>;
}

function User() {
  const { preferences, changeAvatar, syncProfile, confirm, pickImage, notify, refresh } = useScreen();
  const { profile } = preferences;
  return <Surface variant="group">
    <div data-setting-key="avatar">
      <SettingRow label={s.avatar} compact>
        <Row wrap justify="end">
          <Avatar name={profile.displayName} src={profile.avatar ?? undefined} />
          <Button onClick={() => pickImage(changeAvatar)}>{s.changeAvatar}</Button>
          {profile.avatar && <Button icon="trash" aria-label={s.removeAvatar} variant="destructive" onClick={() => confirm({
            title: s.avatarTitle, action: s.removeAvatar, tone: 'danger', failure: s.avatarFailed, onConfirm: () => changeAvatar(null),
          })} />}
        </Row>
      </SettingRow>
    </div>
    <div data-setting-key="displayName">
      <CommitInput label={m.name} value={profile.displayName} limit={128} required={s.emptyName} commit={async next => {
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
  const options = [{ value: 'off', label: m.off }, { value: 'collapsed', label: s.collapsed },
    { value: 'expanded', label: s.expanded }] as const;
  return <Surface variant="group">
    <div data-setting-key="theme">
      <SegmentedControl label={m.theme} value={appearance.theme} options={[
        { value: 'system', label: s.system }, { value: 'light', label: s.light }, { value: 'dark', label: s.dark },
      ]} onValueChange={next => { void changeAppearance('theme', next).then(refresh); refresh(); }} />
    </div>
    {(['thinking', 'tools'] as const).map(key => <div key={key} data-setting-key={key === 'thinking' ? 'showThinking' : 'toolDetails'}>
      <SegmentedControl label={m[key]} options={options} value={appearance.reading?.[key] ?? 'expanded'}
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
    <Surface variant="group">
      <div data-setting-key="name"><CommitInput label={w.name} limit={80} value={draft.name ?? ws.name}
        required={w.nameRequired} commit={name => update({ name })} /></div>
      <div data-setting-key="directory"><Stack gap="xs">
        <Row justify="between"><Text variant="label">{w.directory}</Text>
          <CopyButton text={ws.dir} copyLabel={w.copyDirectory} copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} />
        </Row><Text variant="secondary">{ws.dir}</Text>
      </Stack></div>
      <div data-setting-key="chats"><SettingRow compact label={w.chats}><Text>{ws.sessions.length}</Text></SettingRow></div>
    </Surface>
    <Surface variant="group">
      <div data-setting-key="trustPolicy"><SegmentedControl label={w.trustPolicy} value={draft.policy ?? ws.policy}
        options={[{ value: 'trust', label: w.trusted }, { value: 'block', label: w.blocked }]}
        onValueChange={policy => update({ policy })} /></div>
      <DirectoryRow settingKey="prompt" title={i18n.prompts.project} disabled={pending} onClick={projectPrompt}
        detail={failed ? <Status tone="error">{i18n.prompts.loadFailed}</Status> : undefined}
        trailing={pending ? <Spinner aria-label={i18n.chat.loading} /> : undefined} />
      <NavigationRow settingKey="resources" label={w.extensions} onClick={() => workspaces.open('resources', modal)} />
      <NavigationRow settingKey="mcp" label={i18n.mcp.title} onClick={() => workspaces.open('mcp', modal)} />
    </Surface>
    <Surface variant="group"><NavigationRow settingKey="switch" label={w.switchWorkspace} onClick={() => workspaces.open('switch', modal)} /></Surface>
  </>;
}

function Security() {
  const { confirmLogout } = useScreen();
  const [old, setOld] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [duration, setDuration] = useState('7');
  return <>
    <Stack data-setting-key="change"><Text variant="secondary">{security.change}</Text>
      <Surface variant="group">
        <Stack gap="lg">
          <PasswordField label={security.oldPassword} value={old} onValueChange={setOld} autoComplete="current-password" toggleLabel={i18n.ui.showPassword} />
          <PasswordField label={security.newPassword} value={next} onValueChange={v => { setNext(v); setError(''); }} placeholder={security.enterNew} autoComplete="new-password" toggleLabel={i18n.ui.showPassword} />
          <PasswordField label={security.confirm} value={again} onValueChange={v => { setAgain(v); setError(''); }} autoComplete="new-password" toggleLabel={i18n.ui.showPassword} />
          {error && <Status tone="error">{error}</Status>}
        </Stack>
        <Row justify="center"><Button variant="primary" disabled={!old || !next || !again}
          onClick={() => setError(next.length < 8 ? security.enterNew : next !== again ? m.invalidPassword : m.unavailable)}>{security.update}</Button></Row>
      </Surface>
    </Stack>
    <Stack><Text variant="secondary">{security.sessions}</Text>
      <Surface variant="group">
        <div data-setting-key="duration"><SettingRow compact label={security.duration}>
          <Select aria-label={security.duration} value={duration} onValueChange={v => v && setDuration(v)}
            options={[7, 30, 90].map(n => ({ value: String(n), label: security.days(n) })).concat({ value: 'forever', label: security.forever })} />
        </SettingRow></div>
        <Row data-setting-key="logout" justify="center"><Button variant="destructive" onClick={confirmLogout}>{security.logout}</Button></Row>
      </Surface>
    </Stack>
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
          options={[{ value: 'off', label: m.off }, { value: 'streaming', label: advanced.stream }, { value: 'idle', label: advanced.idle }]}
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
    <Button large variant="danger" onClick={() => { Object.assign(state, advancedDefaults()); reset(generation + 1); }}>{advanced.reset}</Button>
  </Stack>;
}

function Privacy() {
  const { showHistory, notify } = useScreen();
  return <Surface variant="group">
    <NavigationRow settingKey="archive" label={s.archived} onClick={showHistory} />
    <NavigationRow settingKey="import" label={s.importChat} onClick={() => notify(i18n.unsupported.action(s.importChat))} />
  </Surface>;
}

export function mountSettings(host: HTMLElement, id: string, options: SettingsOptions) {
  const pages = { user: User, appearance: Appearance, models: ProvidersPage, workspace: Workspace,
    privacy: Privacy, security: Security, advanced: Advanced };
  const Page = pages[id as keyof typeof pages];
  return mountScreens(host, <Page />, options);
}
