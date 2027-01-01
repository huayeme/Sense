import { useState, type ReactNode } from 'react';
import type { Actions, Conversation, Prompt, PromptScope } from '../index.ts';
import type { Modal, showToast } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import { Button, Dialog, FormActions, Panel, Stack, Status, Surface, Switch, Textarea } from '../ui.ts';
import { mountView } from './screen.tsx';

const { prompts: text, chat } = i18n;

function createEditor(scope: PromptScope, actions: Actions, initial: Prompt, notify: typeof showToast, item?: Conversation) {
  const auto = scope === 'project';
  let saved = { ...initial, body: initial.body.replace(/\r\n?/g, '\n') };
  let draft = saved;
  let writing: Promise<boolean> | undefined;
  const dirty = () => saved.body !== draft.body || saved.enabled !== draft.enabled;
  function commit(): Promise<boolean> {
    if (writing) return writing.then(ok => ok && commit());
    if (!dirty()) return Promise.resolve(true);
    const next = draft;
    writing = (async () => {
      if (item && !item.id) actions.preparePrompt(item, next);
      else await actions.savePrompt(scope, item?.id, next);
      saved = next;
      return true;
    })().catch(() => false).finally(() => { writing = undefined; });
    return writing;
  }
  function Editor({ close, cancel }: { close(): void; cancel?(): void }) {
    const [value, setValue] = useState(draft);
    const [busy, wait] = useState(false);
    const [error, fail] = useState(false);
    function change(next: Prompt) { draft = next; setValue(next); fail(false); }
    async function save() {
      if (!auto) wait(true);
      const ok = await commit();
      wait(false); fail(!ok);
      if (ok && !auto) {
        close();
        notify(item && !item.id ? text.prepared : text.saved, 'success');
      }
    }
    return <form onSubmit={event => { event.preventDefault(); if (!busy && dirty()) void save(); }}>
      <Stack gap="lg">
        <Switch label={text.enable(text[scope])} disabled={busy} checked={value.enabled} onCheckedChange={enabled => {
          change({ ...value, enabled }); if (auto) void save();
        }} />
        <Textarea aria-label={text[scope]} value={value.body} disabled={!value.enabled || busy} maxLength={100000}
          onValueChange={body => change({ ...value, body })} onBlur={() => { if (auto) void save(); }} />
        {error && <Status tone="error">{text.saveFailed}</Status>}
        {auto ? error && <Button onClick={save}>{chat.retry}</Button> : <FormActions
          submit={{ label: error ? chat.retry : text.save, disabled: !dirty(), loading: busy }}
          cancel={cancel && { label: chat.cancel, onClick: cancel }} />}
      </Stack>
    </form>;
  }
  return { Editor, dirty, busy: () => !!writing, beforeLeave: async () => {
    if (auto) { await commit(); return true; }
    return !writing;
  } };
}

export function openPromptPage(modal: Modal, scope: 'project' | 'system', actions: Actions, prompt: Prompt, notify: typeof showToast) {
  const { Editor, dirty, beforeLeave } = createEditor(scope, actions, prompt, notify);
  let view: ReturnType<typeof mountView>;
  modal.pushSubpage({ title: text[scope], isDirty: dirty, beforeLeave,
    render(body, page) { view = mountView(body, () => <Surface variant="group"><Editor close={page.back} /></Surface>); },
    onBack() { view.dispose(); },
  });
}

export function openSessionSettings(item: Conversation, actions: Actions, prompt: Prompt, notify: typeof showToast) {
  const { Editor, dirty, busy } = createEditor('session', actions, prompt, notify, item);
  const host = document.createElement('div');
  document.body.append(host);
  function close() { view.dispose(); host.remove(); }
  function SessionSettings(): ReactNode {
    const [confirm, ask] = useState(false);
    function cancel() {
      if (busy()) return;
      if (dirty()) ask(true);
      else close();
    }
    return <Panel title={chat.settings} open closeLabel={i18n.ui.closeTitle(chat.settings)} onClose={cancel}>
      <Editor close={close} cancel={cancel} />
      <Dialog open={confirm} onOpenChange={ask} title={chat.discardTitle} closeLabel={chat.cancel}
        confirm={{ label: chat.discard, onConfirm: close }} />
    </Panel>;
  }
  const view = mountView(host, () => <SessionSettings />);
}
