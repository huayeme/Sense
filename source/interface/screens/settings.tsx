import { useState } from 'react';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, CopyInput, FilePicker, Heading, Input, NavigationRow, Row, SegmentedControl,
  SettingRow, Spinner, Stack, Status, Surface, Switch, Text } from '../ui.ts';
import { ProvidersPage } from './providers.tsx';
import { mountScreens, useScreen, type SettingsOptions } from './screen.tsx';
import { General, PromptEntry } from './general.tsx';
import { Resources } from './resources.tsx';
import { Mcp } from './mcp.tsx';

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

function User() {
  const { preferences, changeAvatar, avatarOperation, syncProfile, confirm, notify, refresh } = useScreen();
  const changing = avatarOperation();
  const { profile } = preferences;
  return <Surface variant="group">
    <div data-setting-key="avatar">
      <SettingRow label={s.avatar} compact>
        <Row wrap justify="end">
          <Avatar name={profile.displayName} src={profile.avatar ?? undefined} />
          <FilePicker label={s.changeAvatar} onFiles={([file]) => changeAvatar(file)}>
            {open => <Button loading={changing === 'upload'} disabled={!!changing} onClick={() => open('image/*')}>{s.changeAvatar}</Button>}
          </FilePicker>
          {profile.avatar && <Button icon="trash" aria-label={s.removeAvatar} variant="destructive" disabled={!!changing} onClick={() => confirm({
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
  const { preferences: { appearance }, changeAppearance } = useScreen();
  const options = [{ value: 'off', label: s.off }, { value: 'collapsed', label: s.collapsed },
    { value: 'expanded', label: s.expanded }] as const;
  return <Surface variant="group">
    <div data-setting-key="theme">
      <SegmentedControl label={s.theme} value={appearance.theme} options={[
        { value: 'system', label: s.system }, { value: 'light', label: s.light }, { value: 'dark', label: s.dark },
      ]} onValueChange={next => changeAppearance('theme', next)} />
    </div>
    <div data-setting-key="greeting"><SettingRow label={s.greeting} compact>
      <Switch aria-label={s.greeting} checked={appearance.greeting} onCheckedChange={next => changeAppearance('greeting', next)} />
    </SettingRow></div>
    {([['thinking', 'showThinking'], ['tools', 'toolDetails']] as const).map(([key, field]) => <div key={key} data-setting-key={field}>
      <SegmentedControl label={s[field]} options={options} value={appearance[key]}
        onValueChange={next => changeAppearance(key, next)} />
    </div>)}
  </Surface>;
}

function ResourcesPage() {
  const { workspaces, actions, guard } = useScreen();
  const [id] = useState(workspaces.activeId);
  return <Resources actions={actions} id={id} guard={guard} />;
}

function McpPage() {
  const { workspaces, actions, confirm, guard, modal } = useScreen();
  const [id] = useState(workspaces.activeId);
  return <Mcp actions={actions} id={id} confirm={confirm} guard={guard} canDiscard={() => modal.canDiscard(guard)} />;
}

function Workspace() {
  const { workspaces, actions } = useScreen();
  const ws = workspaces.current;
  if (ws.status === 'loading') return <Spinner aria-label={i18n.chat.loading} />;
  if (ws.status === 'error') return <Button onClick={actions.retryWorkspace}>{i18n.recovery.sessions}</Button>;
  return <>
    <Stack><Heading level={3} variant="group">{w.details}</Heading>
      <Surface variant="group">
        <div data-setting-key="name"><SettingRow compact label={w.name}><Text>{ws.name}</Text></SettingRow></div>
        <div data-setting-key="directory"><SettingRow label={w.directory} field="text">
          <CopyInput aria-label={w.directory} value={ws.dir} copyLabel={w.copyDirectory}
            copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} />
        </SettingRow></div>
        <div data-setting-key="chats"><SettingRow compact label={w.chats}><Text>{ws.sessions.length}</Text></SettingRow></div>
      </Surface>
    </Stack>
    <Stack><Heading level={3} variant="group">{w.config}</Heading>
      <Surface variant="group">
        <div data-setting-key="trustPolicy"><SettingRow compact label={w.trustPolicy}>
          <Text>{ws.projectTrusted === undefined ? i18n.ui.missing : ws.projectTrusted ? w.trusted : w.blocked}</Text>
        </SettingRow></div>
        <PromptEntry scope="project" />
      </Surface>
    </Stack>
    <workspaces.Packages />
    <Stack><Heading level={3} variant="group">{w.manage}</Heading>
      <Surface variant="group"><div data-setting-key="switch">
        <SettingRow compact label={w.switchWorkspace}><Text variant="secondary">{i18n.unsupported.notSupported}</Text></SettingRow>
      </div></Surface>
    </Stack>
  </>;
}

function Security() {
  const { confirmLogout, actions } = useScreen();
  const expires = actions.sessionExpiresAt();
  const until = expires === undefined ? i18n.ui.missing : security.until(new Date(expires).toLocaleString(i18n.app.locale, {
    dateStyle: 'medium', timeStyle: 'short',
  }));
  return <>
    <Stack data-setting-key="change"><Heading level={3} variant="group">{security.passwordSection}</Heading>
      <Surface variant="group">
        <Stack align="center">
          <Text variant="secondary">{i18n.unsupported.action(security.change)}</Text>
          <Button disabled>{security.update}</Button>
        </Stack>
      </Surface>
    </Stack>
    <Stack><Heading level={3} variant="group">{security.sessions}</Heading>
      <Surface variant="group">
        <div data-setting-key="duration"><SettingRow compact label={security.duration}><Text>{until}</Text></SettingRow></div>
        <Row data-setting-key="logout" justify="center">
          <Button variant="destructive" onClick={confirmLogout}>{security.logout}</Button>
        </Row>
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
    <Status>{i18n.unsupported.advanced}</Status>
    <Stack data-setting-key="thinkingBudget"><Heading level={3} variant="group">{s.thinkingBudget}</Heading>
      <Surface variant="group">{(Object.keys(budgets) as (keyof typeof budgets)[]).map(key =>
        <div data-setting-key={key} key={key}><CommitInput label={budgets[key]} value={String(state.budgets[key])} min={1}
          commit={v => { state.budgets[key] = +v; refresh(); }} /></div>)}</Surface>
    </Stack>
    <Stack data-setting-key="connection"><Heading level={3} variant="group">{s.connection}</Heading>
      <Surface variant="group">
        <div data-setting-key="transport"><SegmentedControl label={s.transport} value={state.transport}
          options={[{ value: 'auto', label: i18n.chat.auto }, { value: 'sse', label: advanced.sse }, { value: 'websocket', label: advanced.webSocket }]}
          onValueChange={value => { state.transport = value; refresh(); }} /></div>
        <div data-setting-key="warmup"><SegmentedControl label={s.warmup} value={state.cacheWarming}
          options={[{ value: 'off', label: s.off }, { value: 'streaming', label: advanced.stream }, { value: 'idle', label: advanced.idle }]}
          onValueChange={value => { state.cacheWarming = value; refresh(); }} /></div>
      </Surface>
    </Stack>
    <Stack data-setting-key="retryTimeout"><Heading level={3} variant="group">{s.retryTimeout}</Heading>
      <Surface variant="group">
        <div data-setting-key="autoRetry"><SettingRow compact label={s.autoRetry}>
          <Switch aria-label={s.autoRetry} checked={state.retryEnabled} onCheckedChange={v => { state.retryEnabled = v; refresh(); }} />
        </SettingRow></div>
        {(Object.keys(retries) as (keyof typeof retries)[]).map(key =>
          <div data-setting-key={key} key={key}><CommitInput label={retries[key]} value={String(state[key])} min={0}
            disabled={!state.retryEnabled && key !== 'httpIdleTimeoutMs'} commit={v => { state[key] = +v; refresh(); }} /></div>)}
      </Surface>
    </Stack>
    <Button large variant="destructive" onClick={() => { Object.assign(state, advancedDefaults()); reset(generation + 1); }}>{advanced.reset}</Button>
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
  const pages = { user: User, appearance: Appearance, general: General, models: ProvidersPage,
    resources: ResourcesPage, mcp: McpPage, workspace: Workspace,
    privacy: Privacy, security: Security, advanced: Advanced };
  const Page = pages[id as keyof typeof pages];
  return mountScreens(host, <Page />, options);
}
