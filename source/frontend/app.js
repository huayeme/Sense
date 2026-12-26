import { createView } from './ui.js';

async function api(action, input) {
  const response = await fetch(`/api/${action}`, input === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sense': '1' },
    body: JSON.stringify(input),
  }).catch(() => { throw new Error('offline'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

const order = ['anthropic', 'openai', 'deepseek', 'google', 'openai-codex', 'github-copilot', 'openrouter'];
const rank = p => (p.connection || p.custom ? 0 : 100) + (order.includes(p.id) ? order.indexOf(p.id) : order.length);
const matches = (item, query) => `${item.name} ${item.id}`.toLowerCase().includes(query.trim().toLowerCase());
const state = { providers: [], current: null, group: 'chat', filter: '', query: '' };
const view = createView(dispatch);
let login, saving = false;

function select(id) {
  state.current = state.providers.find(p => p.id === id) ?? null;
  state.group = state.current?.models[0]?.type ?? 'chat';
  state.query = '';
  render();
}

async function load(id, initial = false) {
  state.providers = await api('catalog');
  state.providers.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  state.filter = '';
  select(initial ? state.providers[0]?.id : id);
}

function render(part) {
  const { current, group, filter, query, providers } = state;
  const visible = providers.filter(p => matches(p, filter) || p.models.some(m => matches(m, filter)));
  const groups = ['chat', 'image', 'classifier'].map(type => ({ type, count: current?.models.filter(m => m.type === type).length ?? 0 }))
    .filter(g => g.count || (g.type === 'chat' && current?.custom));
  const models = current?.models.filter(m => m.type === group && matches(m, query)) ?? [];
  view.render({ ...state, visible, groups, models }, part);
}

async function cancelLogin() {
  const previous = login;
  login = undefined;
  if (previous?.ticket) await api('oauth/cancel', { ticket: previous.ticket }).catch(() => {});
}

async function signIn() {
  const session = { id: state.current.id };
  login = session;
  view.authorize({});
  try {
    let step = await api('oauth/start', { provider: session.id });
    session.ticket = step.ticket;
    if (login !== session) return api('oauth/cancel', { ticket: session.ticket });
    while (login === session) {
      if (step.status === 'done') {
        login = undefined;
        view.close();
        return await load(session.id);
      }
      if (step.status !== 'waiting') throw new Error(step.status === 'expired' ? 'expired' : 'authFailed');
      view.authorize(step);
      await new Promise(resolve => setTimeout(resolve, 900));
      if (login !== session) return;
      step = await api('oauth/status', { ticket: session.ticket });
    }
  } catch (error) {
    if (login !== session && login !== undefined) return;
    if (login === session) await cancelLogin();
    view.error(error.message);
  }
}

async function save(action, values) {
  if (saving) return;
  saving = true;
  view.busy(true);
  try {
    if (action === 'oauth/answer') {
      if (!login) throw new Error('expired');
      await api(action, { ticket: login.ticket, value: values.value });
      return;
    }
    const provider = state.current?.id;
    const result = await api(action, { ...values, provider });
    view.close();
    await load(action === 'providers/remove' ? null : result.id);
  } finally {
    saving = false;
    view.busy(false);
  }
}

async function dispatch(action, value) {
  try {
    switch (action) {
      case 'reload': return await load(null, true);
      case 'provider': return select(value);
      case 'overview': return select(null);
      case 'manage': return select(state.providers[0]?.id);
      case 'filter': state.filter = value; return render('providers');
      case 'query': state.query = value; return render('models');
      case 'group': state.group = value; state.query = ''; return render('catalog');
      case 'language': view.language(); return render();
      case 'oauth': return await signIn();
      case 'cancel': return await cancelLogin();
      case 'submit': return await save(value.action, value.fields);
      default: view.dialog(action, state.current, value);
    }
  } catch (error) { view.error(error.message); }
}

window.addEventListener('pagehide', () => {
  if (login?.ticket) fetch('/api/oauth/cancel', {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Sense': '1' },
    body: JSON.stringify({ ticket: login.ticket }),
  }).catch(() => {});
});
view.loading();
dispatch('reload');
