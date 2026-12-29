import type { Actions, Provider, AuthMethod, LoginEvent } from '../index.ts';
import type { Modal, PageContext } from '../components/index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createButton, createCopyButton, createInput, createFormSection, createField, createLoginStage, createLoginChoice,
  createSettingRow, createStatus, el, setFormActions, showToast,
} from '../components/index.ts';

import { loginChoice, loginField, loginNotice } from './login-copy.ts';

export function openLogin({ login, answer }: Actions, modal: Modal, provider: Provider, method: AuthMethod,
  key: string, onSuccess: () => Promise<void>, onFinish?: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  const oauth = method === 'oauth';
  const text = i18n.login;
  const stage = !provider.connected && document.documentElement.dataset.theme === 'light'
    ? createLoginStage(provider.id, provider.name) : null;
  let ctx: PageContext | undefined, section: HTMLElement, status: HTMLElement, prompt: HTMLElement | undefined, done: HTMLButtonElement;
  let respond: (() => void) | undefined;

  function showPage() {
    if (ctx) return;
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
          variant: 'primary', onClick: () => respond?.(),
        });
        done.hidden = true;
        if (stage) section.append(done);
        else setFormActions(container, { secondary: cancel, submit: done });
      },
    });
  }

  function notice(event: Extract<LoginEvent, {type: 'notice'}>) {
    showPage();
    const copy = loginNotice(event);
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

  function ask(step: Extract<LoginEvent, {type: 'prompt'}>) {
    async function submit(value: string) {
      prompt?.remove();
      if (ctx) {
        done.hidden = true;
        status.hidden = false;
        status.textContent = text.waiting;
      }
      try { await answer(step.id, value, signal); }
      catch {
        if (signal.aborted) return;
        showToast(text.submitFailed, 'error');
        controller.abort();
        ctx?.back();
      }
    }
    if (!oauth && step.secret && key) {
      void submit(key);
      key = '';
      return;
    }
    showPage();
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

  if (oauth || (stage && !key)) showPage();
  login(provider.id, method, signal, event => {
    if (signal.aborted) return;
    if (event.type === 'notice') notice(event);
    if (event.type === 'prompt') ask(event);
  }).then(async () => {
    if (signal.aborted) return;
    if (ctx) await ctx.back();
    await onSuccess();
  }).catch(() => {
    if (signal.aborted) return;
    const message = oauth ? text.failed : text.credentialsFailed;
    if (!ctx) return showToast(message, 'error');
    prompt?.remove();
    done.hidden = true;
    status.hidden = false;
    status.textContent = message;
  }).finally(onFinish);
  return controller;
}
