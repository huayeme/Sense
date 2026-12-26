import { createView } from '/ui.js';

/** @import { AuthorizationStep, Dispatch, FormFields, Group, SubmitIntent, ViewState } from '/ui.js' */

/** @satisfies {Record<SubmitIntent, string>} */
const routes = {
  createProvider: 'providers/add', updateProvider: 'providers/edit', removeProvider: 'providers/remove',
  addModels: 'models/add', updateModel: 'models/edit', removeModel: 'models/remove',
  saveKey: 'key', disconnect: 'logout', answerAuthorization: 'oauth/answer',
};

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
/** @type {Pick<ViewState, 'providers' | 'current' | 'group' | 'filter'>} */
const state = { providers: [], current: null, group: 'chat', filter: '' };
const view = createView(dispatch);
/** @typedef {AuthorizationStep & { ticket: string; status: 'waiting' | 'done' | 'expired' | 'failed' }} LoginStep */
/** @type {{id: string; step: LoginStep} | undefined} */
let login;
let saving = false;

function select(id) {
  state.current = state.providers.find(p => p.id === id) ?? null;
  if (!id) state.filter = '';
  state.group = 'chat';
  render();
}

async function load(id, initial = false) {
  state.providers = await api('catalog');
  state.providers.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  state.filter = '';
  select(initial ? state.providers[0]?.id : id);
}

function render(part) {
  const query = state.filter.trim().toLowerCase();
  const matches = item => item.name.toLowerCase().includes(query) || item.id.toLowerCase().includes(query);
  const visible = state.providers.filter(p => matches(p) || p.models.some(matches));
  if (part === 'filter') {
    const exact = query && visible.find(p => p.name.toLowerCase() === query || p.id.toLowerCase() === query);
    state.current = exact || (state.current && visible.includes(state.current) ? state.current : visible.find(matches) ?? visible[0] ?? null);
  }
  const { current } = state;
  // A provider match shows its full catalog; a model match narrows both tabs and rows.
  const list = !current ? [] : matches(current) ? current.models : current.models.filter(matches);
  /** @type {Group[]} */
  const types = ['chat', 'image', 'classifier'];
  const groups = types.map(type => ({ type, count: list.filter(m => m.type === type).length }))
    .filter(g => g.count || (g.type === 'chat' && current?.custom && !current.models.length));
  if (!groups.some(g => g.type === state.group)) state.group = groups[0]?.type ?? 'chat';
  const models = list.filter(m => m.type === state.group);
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
        return await load(session.id);
      }
      if (step.status !== 'waiting') throw new Error(step.status === 'expired' ? 'expired' : 'authFailed');
      view.authorize({ url: step.url, code: step.code, prompt: step.prompt });
      await new Promise(resolve => setTimeout(resolve, 900));
      if (login !== session) return;
      const beforePoll = session.step;
      const next = await api('oauth/status', { ticket: beforePoll.ticket });
      // A successful answer supersedes an older poll still in flight.
      if (session.step === beforePoll) session.step = next;
    }
  } catch (error) {
    if (login !== session && login !== undefined) return;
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
    await load(intent === 'removeProvider' ? null : result.id);
  } finally {
    saving = false;
    view.busy(false);
  }
}

async function toggleModel({ modelId, enabled }) {
  const { current, group } = state;
  const model = current?.models.find(m => m.type === group && m.id === modelId);
  if (!current || !model) throw new Error('unknown');
  const previous = model.enabled;
  model.enabled = enabled;
  try {
    await api('models/enable', { provider: current.id, type: group, modelId, enabled });
  } catch (error) {
    model.enabled = previous;
    if (state.current === current && state.group === group) render('catalog');
    throw error;
  }
}

/** @type {Dispatch} */
async function dispatch(...[action, value]) {
  try {
    switch (action) {
      case 'reload': return await load(null, true);
      case 'provider': return select(value);
      case 'overview': return select(null);
      case 'manage': return select(state.providers[0]?.id);
      case 'filter': state.filter = value; return render('filter');
      case 'group':
        if (value === 'chat' || value === 'image' || value === 'classifier') state.group = value;
        return render('catalog');
      case 'toggleModel': return await toggleModel(value);
      case 'language': view.language(); return render();
      case 'oauth': return await signIn();
      case 'cancel': return await cancelLogin();
      case 'pagehide': return leave();
      case 'submit': return await save(value.intent, value.fields);
      default: view.dialog(action, state.current, value);
    }
  } catch (error) { view.error(error.message); }
}

function leave() {
  if (login?.step.ticket) fetch('/api/oauth/cancel', {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Sense': '1' },
    body: JSON.stringify({ ticket: login.step.ticket }),
  }).catch(() => {});
}
view.loading();
dispatch('reload');
