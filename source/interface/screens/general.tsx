import { useState } from 'react';
import type { EnterBehavior, EnterDevice, Thinking } from '../index.ts';
import { modelGroups, thinkingLevels } from '../features/model-choices.ts';
import { i18n } from '../i18n/index.ts';
import { Button, DirectoryRow, Heading, SegmentedControl, Select, SettingRow, Spinner, Stack, Status, Surface } from '../ui.ts';
import { useFieldErrors, useScreen } from './screen.tsx';

const { chat, settings: s, prompts } = i18n;

export function PromptEntry({ scope }: { scope: 'project' | 'system' }) {
  const { modal, actions, openPrompt } = useScreen();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function open() {
    if (pending) return;
    setPending(true); setFailed(false);
    const current = modal.captureNavigation();
    try {
      const prompt = await actions.readPrompt(scope);
      if (current()) openPrompt(scope, prompt);
    } catch { if (current()) setFailed(true); }
    finally { setPending(false); }
  }
  return <DirectoryRow grouped settingKey={scope === 'system' ? 'systemPrompt' : 'prompt'} title={prompts[scope]}
    disabled={pending} onClick={open} detail={failed ? <Status tone="error">{prompts.loadFailed}</Status> : undefined}
    trailing={pending ? <Spinner aria-label={chat.loading} /> : undefined} />;
}

export function General() {
  const { catalog, actions, preferences, loadCatalog, syncCatalog, guard } = useScreen();
  const errors = useFieldErrors();
  const [saving, setSaving] = useState<'model' | 'thinking' | EnterDevice>();
  const [pendingEnter, setPendingEnter] = useState<EnterBehavior>();
  const groups = modelGroups(catalog, actions);
  const models = groups.flatMap(group => group.items.map(item => ({ ...item, label: i18n.ui.withMeta(group.label, item.label) })));
  const model = models.find(item => item.ref.provider === catalog.defaultModel?.provider && item.ref.id === catalog.defaultModel.id);
  const current = preferences.defaultThinking;
  const levels = model?.levels ?? [];
  const unsupported = current !== 'auto' && !levels.some(level => level.value === current);
  const options = [{ value: 'auto' as const, label: chat.auto }, ...thinkingLevels.filter(option =>
    option.value === current || levels.some(level => level.value === option.value))];
  const placeholder = catalog.defaultModel ? i18n.models.defaultUnavailable : models.length ? chat.selectModel
    : catalog.providers.some(p => p.connected) ? i18n.custom.noModels : i18n.custom.noConnected;
  async function save(field: 'model' | 'thinking' | EnterDevice, write: () => Promise<void>, failure: string) {
    if (guard.submitting) return;
    guard.submitting = true;
    setSaving(field);
    errors.report(field);
    try { await write(); syncCatalog(); }
    catch { errors.report(field, failure); }
    finally { guard.submitting = false; setSaving(undefined); setPendingEnter(undefined); }
  }
  return <>
    <Stack><Heading level={3} variant="group">{chat.newTitle}</Heading>
      <Surface variant="group">
        {catalog.status === 'loading' && <Spinner aria-label={i18n.custom.loading} />}
        {(catalog.refreshFailed || catalog.status === 'error') && <Button onClick={loadCatalog}>{i18n.recovery.models}</Button>}
        {catalog.status === 'ready' && <>
          <div data-setting-key="defaultModel"><SettingRow label={s.defaultModel} field="wide" error={errors.get('model')}>
            <Select aria-label={s.defaultModel} options={models} value={model?.value ?? null} placeholder={placeholder}
              loading={saving === 'model'} disabled={!!saving || catalog.readOnly} onValueChange={value => {
                const item = models.find(choice => choice.value === value);
                if (item && item !== model) void save('model', () => actions.saveDefault(item.ref), i18n.custom.defaultFailed);
              }} />
          </SettingRow></div>
          <div data-setting-key="defaultThinking"><SettingRow label={s.defaultThinking} field="wide" error={errors.get('thinking')}
            description={unsupported && model ? (levels.length ? s.unsupportedLevel : s.noThinking) : undefined}>
            <Select<Thinking> aria-label={s.defaultThinking} value={current} options={options}
              loading={saving === 'thinking'} disabled={!!saving || (!levels.length && current === 'auto')}
              onValueChange={next => { if (next && next !== current) void save('thinking', () => preferences.saveThinking(next), s.saveFailed); }} />
          </SettingRow></div>
        </>}
      </Surface>
    </Stack>
    <Stack data-setting-key="enterBehavior"><Heading level={3} variant="group">{s.enterBehavior}</Heading>
      <Surface variant="group">
        {(['computer', 'handheld'] as const).map(device => <Stack gap="sm" key={device} data-setting-key={device} aria-busy={saving === device || undefined}>
          <SegmentedControl<EnterBehavior> label={s[device]} disabled={!!saving}
            value={saving === device && pendingEnter ? pendingEnter : preferences.enter[device]}
            options={[{ value: 'send', label: chat.send }, { value: 'newline', label: s.newline }]}
            onValueChange={next => {
              if (guard.submitting || next === preferences.enter[device]) return;
              setPendingEnter(next);
              void save(device, () => preferences.saveEnter(device, next), s.saveFailed);
            }} />
          {errors.get(device) && <Status tone="error">{errors.get(device)!}</Status>}
        </Stack>)}
      </Surface>
    </Stack>
    <Surface variant="group"><PromptEntry scope="system" /></Surface>
  </>;
}
