import type { Actions, Prompt, PromptScope, Conversation } from '../index.ts';
import type { Modal } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  beginEntry, createStatus, setSubmitting, setFormActions, createButton, createTextarea, createFormSection, createSwitch, openModal, showToast,
} from '../components/index.ts';

const text = i18n.prompts;

export async function loadPrompt(button: HTMLButtonElement, actions: Actions, scope: PromptScope, id?: string) {
  const controller = new AbortController();
  const finish = beginEntry(button, controller);
  if (!finish) return;
  try {
    const prompt = await actions.readPrompt(scope, id, controller.signal);
    finish();
    if (!controller.signal.aborted && button.isConnected && !button.closest('[hidden]')) return prompt;
  } catch {
    finish(controller.signal.aborted ? undefined : text.loadFailed);
  }
}

function createEditor(actions: Actions, scope: PromptScope, original: Prompt, item?: Conversation) {
  const pending = item && !item.id;
  const label = text[scope];
  let input: HTMLTextAreaElement, toggle: ReturnType<typeof createSwitch>, saving = false;
  const isDirty = () => input.value !== original.body || toggle.input.checked !== original.enabled;
  const save = createButton(text.save, { variant: 'primary', disabled: true });

  function render(body: HTMLElement, done: () => void, cancel?: HTMLButtonElement) {
    input = createTextarea();
    input.ariaLabel = label;
    input.rows = 16;
    input.maxLength = 100000;
    input.value = original.body;
    original = { ...original, body: input.value };
    input.disabled = !original.enabled;
    toggle = createSwitch({
      label: text.enable(label), checked: original.enabled,
      onChange(enabled) { input.disabled = !enabled; },
    });
    const section = createFormSection(item ? label : text.enable(label), { actions: toggle.root });
    section.classList.add('ui-editor-section');
    section.append(input);
    body.replaceChildren(section);
    const sync = setFormActions(body, { secondary: cancel, submit: save, isDirty: () => !saving && isDirty() });
    save.onclick = async () => {
      if (saving || !isDirty()) return;
      const draft = { enabled: toggle.input.checked, body: input.value };
      saving = true;
      save.classList.remove('ui-retry');
      save.setLabel(text.save);
      save.ariaLabel = null;
      save.setLoading(true);
      setSubmitting(body, true);
      try {
        if (pending) actions.preparePrompt(item, draft);
        else await actions.savePrompt(scope, item?.id, draft);
        original = draft;
        if (body.isConnected) {
          done();
          showToast(pending ? text.prepared : text.saved, 'success');
        }
      } catch {
        save.classList.add('ui-retry');
        save.setLabel(i18n.chat.retry);
        save.ariaLabel = text.saveFailed;
      } finally {
        saving = false;
        setSubmitting(body, false);
        save.setLoading(false);
        sync();
        if (save.ariaLabel) save.focus();
      }
    };
    if (cancel && body.isConnected) (original.enabled ? input : toggle.input).focus({ preventScroll: true });
  }
  return { render, isDirty, save, get saving() { return saving; } };
}

export function openPromptPage(modal: Modal, scope: PromptScope, actions: Actions, prompt: Prompt) {
  if (scope === 'project' && document.documentElement.hasAttribute('data-mobile')) {
    const input = createTextarea();
    input.ariaLabel = text.project;
    input.rows = 16;
    input.maxLength = 100000;
    input.value = prompt.body;
    input.disabled = !prompt.enabled;
    const retry = createButton(i18n.chat.retry, { onClick: () => void commit() });
    const toggle = createSwitch({ label: text.enable(text.project), checked: prompt.enabled,
      onChange(enabled) { input.disabled = !enabled; void commit(); },
    });
    const section = createFormSection(text.enable(text.project), { actions: toggle.root });
    section.classList.add('ui-editor-section');
    const error = createStatus(text.saveFailed, true);
    retry.hidden = error.hidden = true;
    section.append(input, error, retry);
    let saved = { ...prompt, body: input.value };
    let writing: Promise<boolean> | undefined;
    function commit(): Promise<boolean> {
      if (writing) return writing.then(ok => ok && commit());
      const draft = { enabled: toggle.input.checked, body: input.value };
      if (draft.enabled === saved.enabled && draft.body === saved.body) {
        retry.hidden = error.hidden = true;
        return Promise.resolve(true);
      }
      retry.hidden = error.hidden = true;
      writing = actions.savePrompt(scope, undefined, draft).then(() => {
        saved = draft;
        return true;
      }, () => {
        retry.hidden = error.hidden = false;
        return false;
      }).finally(() => { writing = undefined; });
      return writing;
    }
    let failed = false;
    input.onblur = () => void commit();
    modal.pushSubpage({
      title: text.project, isDirty: () => failed,
      async beforeLeave() { failed = !await commit(); return true; },
      render(body) { body.append(section); },
    });
    return;
  }
  const editor = createEditor(actions, scope, prompt);
  modal.pushSubpage({
    title: text[scope], isDirty: editor.isDirty,
    render(body, ctx) { editor.render(body, () => ctx.back()); },
  });
}

export function openSessionSettings(app: HTMLElement, item: Conversation, confirmDiscard: () => Promise<boolean>, actions: Actions, prompt: Prompt) {
  const editor = createEditor(actions, 'session', prompt, item);
  openModal({
    title: i18n.chat.settings, background: app,
    async canClose() { return !editor.saving && (!editor.isDirty() || await confirmDiscard()); },
    render(body, close, cancel) { void editor.render(body, close, cancel); },
  });
}
