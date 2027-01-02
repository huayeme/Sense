import { useEffect, useState } from 'react';
import type { Actions, PromptTemplate } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { Button, DirectoryRow, FormActions, Input, Panel, Region, Row, Spinner, Stack, Status, Text, Textarea } from '../ui.ts';

const text = i18n.templates;
export interface TemplateActions {
  templates(reload?: boolean): Promise<PromptTemplate[]>;
  createTemplate: Actions['createTemplate'];
}

function NewTemplate({ existing, createTemplate, done }: Pick<TemplateActions, 'createTemplate'> & {
  existing: boolean; done(created: boolean): void;
}) {
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [nameError, setNameError] = useState('');
  const [empty, invalid] = useState(false);
  function cancel() { if (!busy) done(false); }
  async function save() {
    if (busy) return;
    fail('');
    if (!name.trim()) return setNameError(text.nameRequired);
    if (!/^[^\s/\\]+$/.test(name)) return setNameError(text.invalidName);
    if (!body.trim()) return invalid(true);
    wait(true);
    try { await createTemplate(name, body); done(true); }
    catch (cause) {
      const code = cause instanceof Error ? cause.message : '';
      if (code === 'TEMPLATE_EXISTS') setNameError(text.exists);
      else fail(code === 'INVALID_INPUT' ? text.invalid : text.failed);
      wait(false);
    }
  }
  return <Panel open title={text.create} closeLabel={i18n.ui.closeTitle(text.create)} onClose={cancel}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}><Stack gap="lg">
      <Input label={text.name} value={name} onValueChange={value => { setName(value); setNameError(''); fail(''); }} placeholder="review"
        autoComplete="off" readOnly={busy} error={nameError} />
      <Textarea label={text.body} value={body} onValueChange={value => { setBody(value); invalid(false); fail(''); }}
        placeholder={text.example} error={empty ? text.bodyRequired : undefined} readOnly={busy} />
      <Text variant="secondary">{text.hint}</Text>
      {existing && <Text variant="secondary">{text.reloadHint}</Text>}
      {error && <Status tone="error">{error}</Status>}
      <FormActions submit={{ label: existing ? text.saveReload : i18n.prompts.save, loading: busy }}
        cancel={{ label: i18n.chat.cancel, onClick: cancel }} />
    </Stack></form>
  </Panel>;
}

export function Templates({ actions, existing, query, select }: {
  actions: TemplateActions; existing: boolean; query: string; select(value: string): void;
}) {
  const [commands, setCommands] = useState<PromptTemplate[]>([]);
  const [loading, wait] = useState(true);
  const [error, fail] = useState('');
  const [creating, create] = useState(false);
  async function load(reload: boolean) {
    wait(true); fail('');
    try { setCommands(await actions.templates(reload)); }
    catch { fail(reload ? text.reloadFailed : text.loadFailed); }
    finally { wait(false); }
  }
  useEffect(() => { void load(false); }, []);
  const matches = commands.filter(item => item.name.startsWith(query));
  if (query && !matches.length && !error && !loading && !creating) return null;
  return <Region kind="bounded"><Stack>
    <Row justify="between">
      <Button variant="ghost" icon="plus" disabled={loading} onClick={() => create(true)}>{text.create}</Button>
      {loading ? <Spinner aria-label={i18n.chat.loading} /> : existing && <Button variant="ghost" icon="refresh" aria-label={text.reload} onClick={() => load(true)} />}
    </Row>
    {error && <Status tone="error">{error}</Status>}
    {matches.map(({ name, description, argumentHint }) => <DirectoryRow key={name} title={`/${name}`} trailing={null}
      detail={[argumentHint, description].filter(Boolean).join(' · ')} onClick={() => select(`/${name} `)} />)}
    {creating && <NewTemplate existing={existing} createTemplate={actions.createTemplate} done={created => {
      create(false); if (created) void load(existing);
    }} />}
  </Stack></Region>;
}
