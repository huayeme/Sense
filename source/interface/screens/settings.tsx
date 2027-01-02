import { useState } from 'react';
import { i18n } from '../i18n/index.ts';
import { Avatar, Button, CopyInput, FilePicker, Heading, Input, NavigationRow, Row, SegmentedControl,
  SettingRow, Spinner, Stack, Status, Surface, Switch, Text } from '../ui.ts';
import { ProvidersPage } from './providers.tsx';
import { mountScreens, useScreen, type SettingsOptions } from './screen.tsx';
import { General, PromptEntry } from './general.tsx';
import { Resources } from './resources.tsx';
import { Mcp } from './mcp.tsx';
import { Advanced } from './advanced.tsx';

const { settings: s, workspace: w, security } = i18n;

function CommitInput({ label, value, limit, required, commit }: {
  label: string; value: string; limit?: number; required?: string;
  commit(value: string): Promise<boolean>;
}) {
  const [text, setText] = useState(value);
  const [error, setError] = useState('');
  const { guard } = useScreen();
  const [saving, wait] = useState(false);
  async function save() {
    if (guard.submitting) return;
    const result = text.trim();
    if (!result && required) { guard.dirty = true; return setError(required); }
    setText(result);
    if (result === value) { guard.dirty = false; return; }
    guard.submitting = true;
    wait(true); setError('');
    try {
      const saved = await commit(result);
      guard.dirty = !saved;
      if (!saved) setError(s.saveFailed);
    } finally { guard.submitting = false; wait(false); }
  }
  return <SettingRow label={label} field="text">
    <Input aria-label={label} value={text} maxLength={limit} error={error} loading={saving} readOnly={saving}
      onValueChange={next => { guard.dirty = next !== value; setText(next); setError(''); }}
      onBlur={save} onKeyDown={event => {
        if (saving || event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape' && text !== value) { event.preventDefault(); event.stopPropagation(); guard.dirty = false; setText(value); setError(''); }
      }} />
  </SettingRow>;
}

function User() {
  const { preferences, changeAvatar, avatarOperation, syncProfile, confirm, preferenceError, refresh } = useScreen();
  const changing = avatarOperation();
  const { profile } = preferences;
  return <Surface variant="group">
    <div data-setting-key="avatar">
      <SettingRow label={s.avatar} compact error={preferenceError('avatar')}>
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
        if (!ok) syncProfile();
        refresh();
        return ok;
      }} />
    </div>
  </Surface>;
}

function Appearance() {
  const { preferences: { appearance }, changeAppearance, preferenceError } = useScreen();
  const options = [{ value: 'off', label: s.off }, { value: 'collapsed', label: s.collapsed },
    { value: 'expanded', label: s.expanded }] as const;
  return <Surface variant="group">
    <Stack gap="sm" data-setting-key="theme">
      <SegmentedControl label={s.theme} value={appearance.theme} options={[
        { value: 'system', label: s.system }, { value: 'light', label: s.light }, { value: 'dark', label: s.dark },
      ]} onValueChange={next => changeAppearance('theme', next)} />
      {preferenceError('theme') && <Status tone="error">{preferenceError('theme')!}</Status>}
    </Stack>
    <div data-setting-key="greeting"><SettingRow label={s.greeting} compact error={preferenceError('greeting')}>
      <Switch aria-label={s.greeting} checked={appearance.greeting} onCheckedChange={next => changeAppearance('greeting', next)} />
    </SettingRow></div>
    {([['thinking', 'showThinking'], ['tools', 'toolDetails']] as const).map(([key, field]) => <Stack gap="sm" key={key} data-setting-key={field}>
      <SegmentedControl label={s[field]} options={options} value={appearance[key]}
        onValueChange={next => changeAppearance(key, next)} />
      {preferenceError(key) && <Status tone="error">{preferenceError(key)!}</Status>}
    </Stack>)}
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

function Privacy() {
  const { showHistory } = useScreen();
  return <Surface variant="group">
    <NavigationRow grouped settingKey="archive" label={s.archived} onClick={showHistory} />
    <div data-setting-key="import"><SettingRow compact label={s.importChat}>
      <Text variant="secondary">{i18n.unsupported.notSupported}</Text>
    </SettingRow></div>
  </Surface>;
}

export function mountSettings(host: HTMLElement, id: string, options: SettingsOptions) {
  const pages = { user: User, appearance: Appearance, general: General, models: ProvidersPage,
    resources: ResourcesPage, mcp: McpPage, workspace: Workspace,
    privacy: Privacy, security: Security, advanced: Advanced };
  const Page = pages[id as keyof typeof pages];
  return mountScreens(host, <Page />, options);
}
