import type { Actions, Prompt, PromptScope, Conversation } from '../index.ts';
import type { Modal } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  setSubmitting, setFormActions, createButton, createTextarea, createFormSection, createSwitch, openModal, showToast,
} from '../components/index.ts';

const text = i18n.prompts;

function createEditor(actions: Actions, scope: PromptScope, item?: Conversation) {
  const pending = item && !item.id;
  const label = text[scope];
  let original: Prompt, input: HTMLTextAreaElement, toggle: ReturnType<typeof createSwitch>, saving = false;
  const isDirty = () => !!original && (input.value !== original.body || toggle.input.checked !== original.enabled);
  const save = createButton(text.save, { variant: 'primary', disabled: true });

  async function render(body: HTMLElement, done: () => void, cancel?: HTMLButtonElement) {
    body.textContent = i18n.chat.loading;
    try {
      original = pending ? item.initialPrompt ?? { enabled: true, body: '' } :
        await actions.readPrompt(scope, item?.id);
    } catch {
      body.textContent = text.loadFailed;
      return;
    }
    input = createTextarea();
    input.ariaLabel = label;
    input.rows = 16;
    input.maxLength = 100000;
    input.value = original.body;
    original.body = input.value;
    input.disabled = !original.enabled;
    toggle = createSwitch({
      label: text.enable(label), checked: original.enabled,
      onChange(enabled) { input.disabled = !enabled; },
    });
    const section = createFormSection(label, { actions: toggle.root });
    section.append(input);
    body.replaceChildren(section);
    const sync = setFormActions(body, { secondary: cancel, submit: save, isDirty: () => !saving && isDirty() });
    save.onclick = async () => {
      if (saving || !isDirty()) return;
      const draft = { enabled: toggle.input.checked, body: input.value };
      saving = true;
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
        showToast(text.saveFailed, 'error');
      } finally {
        saving = false;
        setSubmitting(body, false);
        save.setLoading(false);
        sync();
      }
    };
    if (cancel && body.isConnected) (original.enabled ? input : toggle.input).focus({ preventScroll: true });
  }
  return { render, isDirty, save, get saving() { return saving; } };
}

export function openPromptPage(modal: Modal, scope: PromptScope, actions: Actions) {
  const editor = createEditor(actions, scope);
  modal.pushSubpage({
    title: text[scope], isDirty: editor.isDirty,
    render(body, ctx) { editor.render(body, () => ctx.back()); },
  });
}

export function openSessionSettings(app: HTMLElement, item: Conversation, confirmDiscard: () => Promise<boolean>, actions: Actions) {
  const editor = createEditor(actions, 'session', item);
  openModal({
    title: i18n.chat.settings, background: app,
    async canClose() { return !editor.saving && (!editor.isDirty() || await confirmDiscard()); },
    render(body, close, cancel) { void editor.render(body, close, cancel); },
  });
}
