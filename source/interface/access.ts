import type { Authenticate } from './index.ts';
import { i18n } from './i18n/index.ts';
import { createAccessPasswordInput, createAccessSubmit, createButton, createField, createStatus, el } from './components/index.ts';

const text = i18n.access;

function panel(app: HTMLElement) {
  const page = el('section', 'sense-access');
  const panel = el('div', 'sense-access-panel');
  panel.append(el('h1', 't-title', i18n.app.name));
  page.append(panel);
  app.replaceChildren(page);
  return panel;
}

export function showRetry(app: HTMLElement) {
  panel(app).append(el('p', 't-body', text.failed), createButton(text.retry, { onClick: () => location.reload() }));
}

export function showAccess(app: HTMLElement, setup: boolean, authenticate: Authenticate) {
  const form = el('form', 'sense-access-form');
  form.method = 'post';
  form.noValidate = true;
  const alert = createStatus('', true);
  function field(name: string, title: string, placeholder: string, autocomplete: HTMLInputElement['autocomplete']) {
    const isCode = name === 'code';
    const { input, root } = createAccessPasswordInput(isCode
      ? { placeholder, showLabel: text.showCode, hideLabel: text.hideCode } : { placeholder });
    input.name = name;
    input.id = 'access-' + name;
    input.autocomplete = autocomplete;
    input.spellcheck = false;
    input.autocapitalize = 'none';
    input.required = true;
    const control = createField(root, { label: title, showLabel: setup });
    input.oninput = () => {
      control.setError('');
      alert.textContent = '';
      if (name === 'password' && confirm) confirm.setError('');
    };
    form.append(control.root);
    return { input, ...control };
  }
  const code = setup && field('code', text.code, text.enterCode, 'one-time-code');
  const password = field('password', setup ? text.setPassword : text.password,
    setup ? text.requirements : text.enterPassword, setup ? 'new-password' : 'current-password');
  const confirm = setup && field('confirm', text.confirm, text.repeat, 'new-password');
  const submit = createAccessSubmit(setup ? text.initialize : text.login);
  const actions = el('div', 'sense-access-actions');
  actions.append(submit);
  form.append(alert, actions);
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    alert.textContent = '';
    const data: Parameters<Authenticate>[1] = { password: password.input.value };
    if (code) data.code = code.input.value.trim();
    if (code && !data.code) return code.fail(text.missingCode);
    if (!data.password) return password.fail(text.missingPassword);
    if (confirm && !confirm.input.value) return confirm.fail(text.missingConfirm);
    if (confirm && data.password !== confirm.input.value) return confirm.fail(text.mismatch);
    submit.setLoading(true);
    const fields = form.querySelectorAll('input');
    for (const input of fields) input.readOnly = true;
    try {
      const state = await authenticate(setup, data, () => form.reset());
      if (state.authenticated) return location.replace('./');
      alert.textContent = text.cookies;
    } catch (error) {
      switch (error instanceof Error ? error.message : '') {
        case 'INVALID_CODE': return code && code.fail(text.invalidCode);
        case 'WEAK_PASSWORD': return password.fail(text.weakPassword);
        case 'INVALID_PASSWORD': return password.fail(text.invalidPassword);
        case 'STATE_CHANGED': return location.reload();
        case 'RATE_LIMIT': alert.textContent = text.limited; break;
        default: alert.textContent = text.failed;
      }
    } finally {
      for (const input of fields) input.readOnly = false;
      submit.setLoading(false);
    }
  };
  panel(app).append(form);
}
