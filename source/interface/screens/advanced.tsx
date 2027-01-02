import { useEffect, useLayoutEffect, useState } from 'react';
import type { AdvancedChange, AdvancedSettings } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { Button, Heading, Input, Select, SettingRow, Spinner, Stack, Status, Surface, Switch, Text } from '../ui.ts';
import { useFieldErrors, useScreen } from './screen.tsx';

const { chat, settings: s, advanced: a } = i18n;
const levels = ['minimal', 'low', 'medium', 'high'] as const;
const labels = { minimal: s.minimal, low: chat.low, medium: chat.medium, high: chat.high,
  maxRetries: s.retries, baseDelayMs: s.retryDelay, httpIdleTimeoutMs: a.customTimeout };
type Field = keyof typeof labels;
type Drafts = Partial<Record<Field, { text: string; error?: string }>>;
const presets = [30000, 60000, 120000, 300000, 0];
function duration(ms: number) {
  if (!ms) return a.unlimited;
  if (ms % 60000 === 0) return a.minutes(ms / 60000);
  return ms % 1000 === 0 ? a.seconds(ms / 1000) : a.milliseconds(ms);
}
const timeouts = [...presets.map(ms => ({ value: String(ms), label: duration(ms) })), { value: 'custom', label: a.custom }];

export function Advanced() {
  const { actions, modal } = useScreen();
  const [state, setState] = useState<AdvancedSettings>();
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    actions.readAdvanced(signal).then(data => { if (!signal.aborted) setState(data); }, () => { if (!signal.aborted) fail(true); });
    return () => controller.abort();
  }, [actions, attempt]);
  useLayoutEffect(() => { if (state) modal.revealPending(); }, [state, modal]);
  if (failed) return <Stack align="center"><Status tone="error">{a.loadFailed}</Status>
    <Button onClick={() => { fail(false); retry(attempt + 1); }}>{chat.retry}</Button></Stack>;
  if (!state) return <Spinner aria-label={chat.loading} />;
  return <AdvancedForm state={state} saved={setState} />;
}

function AdvancedForm({ state, saved }: { state: AdvancedSettings; saved(data: AdvancedSettings): void }) {
  const { actions, guard, confirm } = useScreen();
  const errors = useFieldErrors();
  const [saving, setSaving] = useState<AdvancedChange['key'][]>([]);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [custom, setCustom] = useState(false);
  const customTimeout = custom || !presets.includes(state.httpIdleTimeoutMs) || !!drafts.httpIdleTimeoutMs;
  const overrides = levels.some(key => state.budgets[key] !== undefined);
  const busy = saving.length > 0;
  useLayoutEffect(() => {
    guard.dirty = !!Object.keys(drafts).length;
    guard.submitting = busy;
  }, [guard, drafts, busy]);
  function edit(key: Field, text?: string, error?: string) {
    setDrafts(previous => {
      const next = { ...previous };
      if (text === undefined) delete next[key];
      else next[key] = { text, error };
      return next;
    });
  }
  async function save(change: AdvancedChange) {
    const { key } = change;
    if (saving.includes(key) || (guard.submitting && !(key in labels))) return;
    guard.submitting = true;
    setSaving(keys => [...keys, key]);
    errors.report(key);
    try {
      const data = await actions.changeAdvanced(change);
      saved(data);
      if (key === 'reset') { setDrafts({}); errors.clear(); }
      else if (key in labels) edit(key as Field);
      if (key === 'reset' || key === 'httpIdleTimeoutMs') setCustom(false);
    } catch (error) {
      if (key === 'reset') throw error;
      if (key in labels && drafts[key as Field]) edit(key as Field, drafts[key as Field]!.text, s.saveFailed);
      else errors.report(key, s.saveFailed);
    } finally { setSaving(keys => keys.filter(name => name !== key)); }
  }
  function number(key: Field, value: number | undefined, disabled = false) {
    const original = value === undefined ? '' : String(value);
    const draft = drafts[key];
    const positive = key !== 'maxRetries' && key !== 'baseDelayMs';
    function commit() {
      if (!draft || saving.includes(key)) return;
      const text = draft.text.trim();
      if (!/^\d+$/.test(text) || (positive && !+text)) {
        return edit(key, draft.text, positive ? i18n.models.positiveInteger : a.nonNegativeInteger);
      }
      if (+text > 2_147_483_647) return edit(key, draft.text, a.tooLarge);
      if (+text === value) return edit(key);
      void save({ key, value: +text });
    }
    return <div key={key} data-setting-key={key === 'httpIdleTimeoutMs' ? 'customTimeout' : key}>
      <SettingRow label={labels[key]} field="number">
        <Input aria-label={labels[key]} value={draft?.text ?? original} placeholder={value === undefined ? a.inherited : undefined}
          align="end" inputMode="numeric" error={draft?.error} loading={saving.includes(key)}
          disabled={disabled || saving.includes(key) || saving.includes('reset')}
          onValueChange={text => edit(key, text === original ? undefined : text)} onBlur={commit} onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape' && draft) { event.preventDefault(); event.stopPropagation(); edit(key); }
          }} />
      </SettingRow>
    </div>;
  }
  function toggle(key: 'customBudgets' | 'retryEnabled', label: string, description: string, checked: boolean, dirty: boolean) {
    return <SettingRow compact label={label} description={description} error={errors.get(key)}>
      <Switch aria-label={label} checked={checked} loading={saving.includes(key)} disabled={busy || dirty}
        onCheckedChange={value => void save({ key, value })} />
    </SettingRow>;
  }
  return <>
    <Text variant="secondary">{a.scope}</Text>
    <Stack data-setting-key="thinkingBudget"><Heading level={3} variant="group">{s.thinkingBudget}</Heading>
      <Surface variant="group">
        <div data-setting-key="customBudgets">{toggle('customBudgets', a.customBudgets, a.budgetHint, overrides, levels.some(key => !!drafts[key]))}</div>
        {levels.map(key => number(key, state.budgets[key], !overrides || saving.includes('customBudgets')))}
      </Surface>
    </Stack>
    <Stack data-setting-key="connection"><Heading level={3} variant="group">{s.connection}</Heading>
      <Surface variant="group">
        <div data-setting-key="transport"><SettingRow label={s.transport} field="wide" description={a.transportHint} error={errors.get('transport')}>
          <Select aria-label={s.transport} value={state.transport} loading={saving.includes('transport')} disabled={busy} options={[
            { value: 'auto', label: chat.auto }, { value: 'sse', label: a.sse }, { value: 'websocket', label: a.webSocket },
            { value: 'websocket-cached', label: a.cached },
          ] as const} onValueChange={value => { if (value && value !== state.transport) void save({ key: 'transport', value }); }} />
        </SettingRow></div>
        <div data-setting-key="warmup"><SettingRow label={s.warmup} field="wide" description={a.warmHint} error={errors.get('cacheWarming')}>
          <Select aria-label={s.warmup} value={state.cacheWarming} disabled={busy} loading={saving.includes('cacheWarming')} options={[
            { value: 'off', label: s.off }, { value: 'streaming', label: a.stream }, { value: 'idle', label: a.idle },
          ] as const} onValueChange={value => { if (value && value !== state.cacheWarming) void save({ key: 'cacheWarming', value }); }} />
        </SettingRow></div>
      </Surface>
    </Stack>
    <Stack data-setting-key="retryTimeout"><Heading level={3} variant="group">{s.retryTimeout}</Heading>
      <Surface variant="group">
        <div data-setting-key="autoRetry">{toggle('retryEnabled', s.autoRetry, a.retryHint, state.retryEnabled, !!(drafts.maxRetries || drafts.baseDelayMs))}</div>
        {number('maxRetries', state.maxRetries, !state.retryEnabled || saving.includes('retryEnabled'))}
        {number('baseDelayMs', state.baseDelayMs, !state.retryEnabled || saving.includes('retryEnabled'))}
        <div data-setting-key="httpIdleTimeoutMs"><SettingRow label={s.idleTimeout} field="wide" error={errors.get('httpIdleTimeoutMs')}
          description={state.providerTimeoutMs === undefined ? undefined : a.providerTimeout(duration(state.providerTimeoutMs))}>
          <Select aria-label={s.idleTimeout} value={customTimeout ? 'custom' : String(state.httpIdleTimeoutMs)}
            options={timeouts} disabled={busy} loading={saving.includes('httpIdleTimeoutMs') && !drafts.httpIdleTimeoutMs} onValueChange={next => {
              errors.report('httpIdleTimeoutMs');
              if (next === 'custom') setCustom(true);
              else if (next !== null && +next !== state.httpIdleTimeoutMs) void save({ key: 'httpIdleTimeoutMs', value: +next });
              else if (next !== null) { setCustom(false); edit('httpIdleTimeoutMs'); }
            }} />
        </SettingRow></div>
        {customTimeout && number('httpIdleTimeoutMs', state.httpIdleTimeoutMs)}
      </Surface>
    </Stack>
    <Button large variant="destructive" disabled={busy} onClick={() => confirm({ title: a.resetTitle, action: a.reset,
      description: a.resetHint(overrides), content: <Status>{a.resetCost}</Status>, failure: a.resetFailed,
      tone: 'danger', onConfirm: () => save({ key: 'reset', value: true }),
    })}>{a.reset}</Button>
  </>;
}
