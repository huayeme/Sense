import type { Actions, Provider, AuthMethod, LoginEvent } from '../index.ts';
import type { Modal, PageContext } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  beginEntry, createButton, createCopyButton, createInput, createFormSection, createField, createLoginStage, createLoginChoice,
  createSettingRow, createStatus, el, setFormActions, showToast,
} from '../components/index.ts';

import { loginChoice, loginField, loginNotice } from './login-copy.ts';

export function openLogin({ login, answer }: Actions, modal: Modal, provider: Provider, method: AuthMethod,
  key: string, onSuccess: () => Promise<void>, onFinish?: () => void, entry?: HTMLButtonElement) {
  const controller = new AbortController();
  const { signal } = controller;
  const finish = entry && beginEntry(entry, controller);
  if (entry && !finish) return;
  signal.addEventListener('abort', () => finish?.(), { once: true });
  const oauth = method === 'oauth';
  const text = i18n.login;
  const stage = provider.connected ? null : createLoginStage(provider.id, provider.name);
  let ctx: PageContext | undefined, section: HTMLElement, status: HTMLElement, prompt: HTMLElement | undefined;
  let done: ReturnType<typeof createButton>;
  let respond: (() => void) | undefined;
  let interrupted = false, retrying = false, errorNote: HTMLElement | undefined;
  let activeStep: Extract<LoginEvent, {type: 'prompt'}> | undefined, activeInput: HTMLInputElement | undefined;
  const remembered = new Map<string, string>();
  const retryLabel = oauth ? i18n.recovery.authorize : text.reconnect;

  function clearError() {
    errorNote?.remove();
    errorNote = undefined;
  }

  function resetAction() {
    interrupted = false;
    retrying = false;
    done.setLoading(false);
    done.classList.remove('ui-retry');
    done.setLabel(oauth ? text.done : text.continue);
  }

  function showError(message: string) {
    clearError();
    errorNote = el('p', 'ui-field-error ui-login-error', message);
    errorNote.setAttribute('role', 'alert');
    if (stage && done.parentElement) done.before(errorNote);
    else section.append(errorNote);
  }

  function showPage() {
    if (ctx) return;
    finish?.();
    ctx = modal.pushSubpage({
      title: stage ? provider.name : oauth ? text.authTitle(provider.name) : text.title(provider.name),
      providerId: stage ? undefined : provider.id,
      refreshParent: false,
      onBack: () => controller.abort(),
      render(container, page) {
        section = stage?.form ?? createFormSection(oauth ? text.steps : i18n.providers.connection);
        status = createStatus(text.connecting);
        section.append(status);
        container.append(stage?.root ?? section);
        const cancel = createButton(i18n.chat.cancel, { onClick: () => page.back() });
        done = createButton(oauth ? text.done : text.continue, {
          variant: 'primary', onClick: () => {
            if (interrupted) void runAttempt(true);
            else respond?.();
          },
        });
        done.hidden = true;
        if (stage) section.append(done);
        else setFormActions(container, { secondary: cancel, submit: done });
      },
    });
  }

  function notice(event: Extract<LoginEvent, {type: 'notice'}>) {
    const copy = loginNotice(event);
    if (!ctx && !event.url && !event.code && !copy.note) return;
    showPage();
    if (retrying) {
      clearError();
      resetAction();
      if (prompt) prompt.hidden = true;
    }
    if (copy.status) {
      status.hidden = false;
      status.textContent = copy.status;
    } else if (event.code) status.hidden = true;
    if (copy.note) section.append(el('p', 't-caption', copy.note));
    if (event.url && URL.canParse(event.url) && new URL(event.url).protocol === 'https:') {
      const open = createButton(copy.link ?? text.open, {
        icon: 'externalLink', onClick: () => window.open(event.url, '_blank', 'noopener,noreferrer'),
      });
      section.append(open);
    }
    if (event.code) {
      const code = event.code;
      const copyCode = createCopyButton(() => code, { label: text.copy, textButton: true });
      section.append(createSettingRow(text.deviceCode, copyCode, { description: event.code }));
    }
  }

  async function fail(message: string) {
    if (signal.aborted) return;
    if (ctx) {
      interrupted = true;
      retrying = false;
      done.setLoading(false);
      done.classList.add('ui-retry');
      done.setLabel(retryLabel);
      done.hidden = false;
      done.disabled = false;
      status.hidden = true;
      if (prompt) prompt.hidden = false;
      if (activeInput) {
        if (oauth) {
          activeInput.value = '';
          activeInput.disabled = true;
        } else activeInput.disabled = false;
      }
      showError(message === text.submitFailed ? message : oauth ? text.interruptedAuth : text.interrupted);
      return;
    }
    controller.abort();
    if (finish) finish(message, oauth ? i18n.recovery.authorize : i18n.recovery.connect);
    else showToast(message, 'error');
  }

  function ask(step: Extract<LoginEvent, {type: 'prompt'}>) {
    async function submit(value: string) {
      if (!oauth && !step.secret) remembered.set(step.label, value);
      if (prompt) prompt.hidden = true;
      if (ctx) {
        done.hidden = true;
        status.hidden = false;
        status.textContent = text.waiting;
      }
      try { await answer(step.id, value, signal); }
      catch { await fail(text.submitFailed); }
    }
    if (!oauth && step.secret && key) {
      void submit(key);
      key = '';
      return;
    }
    showPage();
    clearError();
    resetAction();
    prompt?.remove();
    prompt = el('div', step.choices ? 'ui-login-options' : '');
    activeStep = step;
    activeInput = undefined;
    if (stage) {
      status.hidden = true;
      done.before(prompt);
    } else section.append(prompt);
    if (step.choices) {
      status.textContent = text.chooseMethod;
      for (const choice of step.choices) {
        const { icon, label, description } = loginChoice(provider.id, choice);
        prompt.append(createLoginChoice(icon, label, () => { void submit(choice.id); }));
        if (description) prompt.append(el('p', 't-caption', description));
      }
      return;
    }
    const field = loginField(step);
    if (field.confirmOnly) {
      status.hidden = false;
      status.textContent = field.label;
      respond = () => { void submit(''); };
      done.hidden = false;
      return;
    }
    status.textContent = text.instructions;
    const input = createInput();
    input.type = step.secret ? 'password' : 'text';
    input.autocomplete = 'off';
    input.placeholder = field.hint || '';
    if (!oauth && !step.secret) input.value = remembered.get(step.label) ?? '';
    activeInput = input;
    respond = () => {
      if (step.secret && !input.value.trim()) return input.focus();
      void submit(input.value);
      input.value = '';
    };
    done.hidden = false;
    input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) done.click(); };
    prompt.append(stage ? createField(input, { label: field.label, showLabel: true }).root
      : createSettingRow(field.label, input, { fullWidth: true }));
  }

  function runAttempt(retry = false) {
    retrying = true;
    if (retry) {
      if (!oauth && activeStep && activeInput && !activeStep.secret) remembered.set(activeStep.label, activeInput.value);
      if (oauth && activeInput) {
        activeInput.value = '';
        activeInput.disabled = true;
      }
      if (activeInput) activeInput.disabled = true;
      clearError();
      done.classList.remove('ui-retry');
      done.setLabel(oauth ? text.done : text.continue);
      done.setLoading(true);
    }
    login(provider.id, method, signal, event => {
      if (signal.aborted) return;
      if (event.type === 'notice') notice(event);
      if (event.type === 'prompt') ask(event);
    }).then(async () => {
      if (signal.aborted) return;
      retrying = false;
      finish?.();
      if (ctx && !await ctx.back()) return;
      await onSuccess();
    }, () => fail(oauth ? text.failed : entry ? i18n.providers.connectFailed : text.credentialsFailed)).finally(onFinish);
  }
  runAttempt();
  return controller;
}
