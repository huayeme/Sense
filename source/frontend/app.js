import { createView } from '/ui.js';

/** @import { AuthorizationStep, Dispatch, Field, FormFields, Group, SubmitIntent, ViewState } from '/ui.js' */

/** @satisfies {Record<SubmitIntent, string>} */
const routes = {
  createProvider: 'providers/add',
  updateProvider: 'providers/edit',
  removeProvider: 'providers/remove',
  addModels: 'models/add',
  updateModel: 'models/edit',
  removeModel: 'models/remove',
  saveKey: 'key',
  disconnect: 'logout',
  answerAuthorization: 'oauth/answer',
};

async function api(action, input) {
  const response = await fetch(
    `/api/${action}`,
    input === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sense': '1' },
          body: JSON.stringify(input),
        }
  ).catch(() => {
    throw new Error('offline');
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

const order = ['anthropic', 'openai', 'deepseek', 'google', 'openai-codex', 'github-copilot', 'openrouter'];
const rank = (p) =>
  (p.connection || p.custom ? 0 : 100) + (order.includes(p.id) ? order.indexOf(p.id) : order.length);
/** @type {Pick<ViewState, 'providers' | 'current' | 'group' | 'filter'>} */
const state = { providers: [], current: null, group: 'chat', filter: '' };
const view = createView(dispatch);
/** @typedef {AuthorizationStep & { ticket: string; status: 'waiting' | 'done' | 'expired' | 'failed' }} LoginStep */
/** @type {{id: string; step: LoginStep} | undefined} */
let login;
let saving = false;
let directoryQuery = '';

function select(id, inheritQuery = true) {
  state.current = state.providers.find((p) => p.id === id) ?? null;
  state.filter =
    state.current && (!inheritQuery || [state.current.name, state.current.id].some((v) =>
      v.toLowerCase().includes(directoryQuery.trim().toLowerCase())
    ))
      ? ''
      : directoryQuery;
  state.group = 'chat';
  render();
}

/** @param {Record<string, Field>[]} [added] */
async function load(id, added = []) {
  state.providers = await api('catalog');
  for (const p of state.providers) p.models.sort((a, b) => Number(b.enabled) - Number(a.enabled));
  state.providers.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const provider = state.providers.find((p) => p.id === id);
  if (provider && added.length) {
    const ids = new Set(added.map((m) => m.modelId));
    provider.models.sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)));
  }
  // Refreshing a detail is not a new navigation: keep its filter and model group.
  if (provider && state.current?.id === id) {
    state.current = provider;
    render();
  } else select(id, false);
}

function render(part) {
  const query = state.filter.trim().toLowerCase();
  const matches = (item) => item.name.toLowerCase().includes(query) || item.id.toLowerCase().includes(query);
  const visible = state.providers.filter((p) => matches(p) || p.models.some(matches));
  if (!state.current) directoryQuery = state.filter;
  const { current } = state;
  const list = !current ? [] : !query ? current.models : current.models.filter(matches);
  /** @type {Group[]} */
  const types = ['chat', 'image', 'classifier'];
  const groups = types
    .map((type) => ({ type, count: list.filter((m) => m.type === type).length }))
    .filter((g) => g.count || (g.type === 'chat' && current?.custom && !current.models.length));
  if (!groups.some((g) => g.type === state.group)) state.group = groups[0]?.type ?? 'chat';
  const models = list.filter((m) => m.type === state.group);
  view.render({ ...state, visible, groups, models }, part);
}

async function cancelLogin() {
  const previous = login;
  login = undefined;
  if (previous?.step.ticket) await api('oauth/cancel', { ticket: previous.step.ticket }).catch(() => {});
}

async function signIn() {
  if (!state.current) throw new Error('unknown');
  login = { id: state.current.id, step: { ticket: '', status: 'waiting' } };
  const session = login;
  view.authorize({});
  try {
    session.step = await api('oauth/start', { provider: session.id });
    if (login !== session) return api('oauth/cancel', { ticket: session.step.ticket });
    while (login === session) {
      const step = session.step;
      if (step.status === 'done') {
        login = undefined;
        view.close();
        return load(session.id).then(() => view.saved()).catch((error) => view.error(error.message));
      }
      if (step.status !== 'waiting') throw new Error(step.status === 'expired' ? 'expired' : 'authFailed');
      view.authorize({ url: step.url, code: step.code, prompt: step.prompt });
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (login !== session) return;
      const beforePoll = session.step;
      const next = await api('oauth/status', { ticket: beforePoll.ticket });
      // A successful answer supersedes an older poll still in flight.
      if (session.step === beforePoll) session.step = next;
    }
  } catch (error) {
    if (login !== session) return;
    if (login === session) await cancelLogin();
    view.error(error.message);
  }
}

/** @param {SubmitIntent} intent @param {FormFields} values */
async function save(intent, values) {
  if (!Object.hasOwn(routes, intent)) throw new Error('invalid');
  const action = routes[intent];
  if (saving) return;
  saving = true;
  view.busy(true);
  try {
    if (intent === 'answerAuthorization') {
      if (!login) throw new Error('expired');
      const session = login;
      session.step = await api(action, { ticket: session.step.ticket, kind: values.kind, value: values.value });
      if (login === session) {
        const { url, code, prompt } = session.step;
        view.authorize({ url, code, prompt });
      }
      return;
    }
    const provider = state.current?.id;
    const result = await api(action, { ...values, provider });
    view.close();
    await load(intent === 'removeProvider' ? null : result.id, Array.isArray(values.models) ? values.models : []);
    view.saved();
  } finally {
    saving = false;
    view.busy(false);
  }
}

async function toggleModel({ modelId, enabled }, use = false) {
  const { current, group } = state;
  const model = current?.models.find((m) => m.type === group && m.id === modelId);
  if (!current || !model) throw new Error('unknown');
  const previous = model.enabled;
  if (saving) return;
  if (use && (group !== 'chat' || !current.connection)) throw new Error('invalid');
  saving = true;
  view.busy(true);
  try {
    if (previous !== enabled) await api('models/enable', { provider: current.id, type: group, modelId, enabled });
    model.enabled = enabled;
  } catch (error) {
    if (state.current === current && state.group === group) render('catalog');
    throw error;
  } finally {
    saving = false;
    view.busy(false);
  }
  render('enabled');
  view.saved(true);
  if (use) {
    render('catalog');
    view.useModel(current.id, modelId);
  }
}

/** @type {Dispatch} */
async function dispatch(...[action, value]) {
  try {
    switch (action) {
      case 'reload':
        return await load(null);
      case 'workspace': {
        const result = await api('workspace').catch(() => null);
        return view.workspace(result?.path ?? '');
      }
      case 'provider':
        return select(value);
      case 'overview':
        return select(null);
      case 'manage':
        return select(state.providers[0]?.id);
      case 'filter':
        state.filter = value;
        return render('filter');
      case 'group':
        if (value === 'chat' || value === 'image' || value === 'classifier') state.group = value;
        return render('catalog');
      case 'useModel':
        return await toggleModel({ modelId: value, enabled: true }, true);
      case 'toggleModel':
        return await toggleModel(value);
      case 'language':
        view.language();
        return render();
      case 'oauth':
        return await signIn();
      case 'cancel':
        return await cancelLogin();
      case 'pagehide':
        return leave();
      case 'submit':
        return await save(value.intent, value.fields);
      default:
        view.dialog(action, state.current, value);
    }
  } catch (error) {
    view.error(error.message);
  }
}

function leave() {
  if (login?.step.ticket)
    fetch('/api/oauth/cancel', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-Sense': '1' },
      body: JSON.stringify({ ticket: login.step.ticket }),
    }).catch(() => {});
}
view.loading();
dispatch('reload');
