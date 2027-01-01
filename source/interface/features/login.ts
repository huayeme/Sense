import { typeElement } from '../atoms/typography.ts';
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

  function clearPrompt() {
    prompt?.remove();
    prompt = undefined;
    activeInput = undefined;
    activeStep = undefined;
    respond = undefined;
  }

  function resetAction() {
    interrupted = false;
    retrying = false;
    done.hidden = true;
    done.setLoading(false);
    done.classList.remove('ui-retry');
    done.setLabel(oauth ? text.done : text.continue);
  }

  function showError(message: string) {
    clearError();
    errorNote = typeElement('p', 'secondary', 'ui-field-error ui-login-error', message);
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

  function notice(event: Extract<LoginEvent, {type: 'notice'}>, attempt: AbortSignal) {
    const copy = loginNotice(event);
    if (!ctx && !event.url && !event.code && !copy.note) return;
    showPage();
    if (retrying) {
      clearError();
      resetAction();
      clearPrompt();
    }
    if (copy.status) {
      status.hidden = false;
      status.textContent = copy.status;
    } else if (event.code) status.hidden = true;
    // Notices belong to one attempt, while the form survives retries.
    function appendNotice(node: HTMLElement) {
      section.append(node);
      attempt.addEventListener('abort', () => node.remove(), { once: true });
    }
    if (copy.note) appendNotice(typeElement('p', 'secondary', '', copy.note));
    if (event.url && URL.canParse(event.url) && new URL(event.url).protocol === 'https:') {
      const open = createButton(copy.link ?? text.open, {
        icon: 'externalLink', onClick: () => window.open(event.url, '_blank', 'noopener,noreferrer'),
      });
      appendNotice(open);
    }
    if (event.code) {
      const code = event.code;
      const copyCode = createCopyButton(() => code, { label: text.copy, textButton: true });
      appendNotice(createSettingRow(text.deviceCode, copyCode, { description: event.code }));
    }
  }

  function fail(message: string) {
    if (ctx) {
      interrupted = true;
      retrying = false;
      done.setLoading(false);
      done.classList.add('ui-retry');
      done.setLabel(retryLabel);
      done.hidden = false;
      done.disabled = false;
      status.hidden = true;
      if (!activeInput) clearPrompt();
      else {
        respond = undefined;
        if (prompt) prompt.hidden = false;
        if (oauth || activeStep?.secret) {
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

  function ask(step: Extract<LoginEvent, {type: 'prompt'}>, attempt: AbortSignal, interrupt: (message: string) => void) {
    let submitted = false;
    async function submit(value: string) {
      if (attempt.aborted || submitted || activeStep !== step) return;
      submitted = true;
      if (!oauth && !step.secret && !step.choices) remembered.set(step.label, value);
      if (prompt) prompt.hidden = true;
      if (ctx) {
        done.hidden = true;
        status.hidden = false;
        status.textContent = text.waiting;
      }
      try { await answer(step.id, value, attempt); }
      catch { if (activeStep === step) interrupt(text.submitFailed); }
    }
    clearPrompt();
    activeStep = step;
    if (!oauth && step.secret && key) {
      void submit(key);
      key = '';
      return;
    }
    showPage();
    clearError();
    resetAction();
    prompt = el('div', step.choices ? 'ui-login-options' : '');
    if (stage) {
      status.hidden = true;
      done.before(prompt);
    } else section.append(prompt);
    if (step.choices) {
      status.textContent = text.chooseMethod;
      for (const choice of step.choices) {
        const { icon, label, description } = loginChoice(provider.id, choice);
        prompt.append(createLoginChoice(icon, label, () => { void submit(choice.id); }));
        if (description) prompt.append(typeElement('p', 'secondary', '', description));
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
      const value = input.value;
      if (oauth || step.secret) input.value = '';
      void submit(value);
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
      if (activeInput) activeInput.disabled = true;
      clearError();
      done.classList.remove('ui-retry');
      done.setLabel(oauth ? text.done : text.continue);
      done.setLoading(true);
    }
    const request = new AbortController();
    const attempt = AbortSignal.any([signal, request.signal]);
    function interrupt(message: string) {
      if (attempt.aborted) return;
      request.abort();
      fail(message);
    }
    login(provider.id, method, attempt, event => {
      if (attempt.aborted) return;
      if (event.type === 'notice') notice(event, attempt);
      if (event.type === 'prompt') ask(event, attempt, interrupt);
    }).then(async () => {
      if (attempt.aborted) return;
      retrying = false;
      finish?.();
      if (ctx && !await ctx.back()) return;
      await onSuccess();
    }, () => interrupt(oauth ? text.failed : entry ? i18n.providers.connectFailed : text.credentialsFailed)).finally(onFinish);
  }
  runAttempt();
  return controller;
}
