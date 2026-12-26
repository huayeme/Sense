import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';

// Use the same two public modules as the browser, with no live account or HTTP server.
const modules = {
  '/ui.js': '../source/interface/components/providers.js',
  '/i18n.js': '../source/interface/i18n/index.js',
};
const hooks = registerHooks({
  resolve(id, context, next) {
    return Object.hasOwn(modules, id)
      ? { shortCircuit: true, url: new URL(modules[id], import.meta.url).href }
      : next(id, context);
  },
});

// Emulate only the controls used by the event contracts.
class Control {
  listeners = {};
  classList = { add() {}, remove() {} };
  addEventListener(name, fn) { this.listeners[name] = fn; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  setAttribute() {}
  removeAttribute() {}
  close() {}
  showModal() {}
  replaceChildren() { this.innerHTML = ''; }
  closest() { return null; }
}
globalThis.HTMLElement = Control;
globalThis.HTMLInputElement = class extends Control {};
globalThis.HTMLButtonElement = class extends Control {};
globalThis.HTMLSelectElement = class extends Control {};
globalThis.HTMLFormElement = class extends Control {
  constructor(intent) {
    super();
    this.dataset = { submit: intent };
    this.elements = [{ name: 'modelId', value: 'demo' }];
  }
};
globalThis.window = new EventTarget();
const modal = new Control();
modal.querySelector = selector => selector === 'form' ? { elements: { namedItem: () => new HTMLInputElement() } } : null;
globalThis.document = Object.assign(new Control(), {
  documentElement: {}, querySelector: selector => selector === '#provider-form' ? modal : new Control(),
});
const submit = intent => modal.listeners.submit({ preventDefault() {}, target: new HTMLFormElement(intent) });

test('the interface emits semantic intents, never API routes', async () => {
  const { createView } = await import('/ui.js');
  const events = [];
  const view = createView((...event) => events.push(event));
  const provider = { id: 'demo', name: 'Demo', fields: [], models: [{ type: 'chat', id: 'demo' }] };
  for (const [dialog, intent] of Object.entries({
    custom: 'createProvider', editProvider: 'updateProvider', dropProvider: 'removeProvider',
    addModel: 'addModels', editModel: 'updateModel', dropModel: 'removeModel',
    key: 'saveKey', logout: 'disconnect', authorize: 'answerAuthorization',
  })) {
    if (dialog === 'authorize') view.authorize({ prompt: { kind: 'manual' } });
    else view.dialog(dialog, provider, 'demo');
    submit(modal.innerHTML.match(/data-submit="([^"]+)"/)[1]);
    assert.deepEqual(events.pop(), ['submit', { intent, fields: { modelId: 'demo' } }]);
  }
});

test('credential labels and authorization notices follow capabilities, not brand IDs', async () => {
  const { createView } = await import('/ui.js');
  const view = createView(async () => {});
  const fields = { id: 'example', name: 'Example', key: true, oauth: true, fields: [], credentialType: 'token', notice: 'googleTerms' };

  for (const action of ['connect', 'manageConnection']) {
    view.dialog(action, fields);
    assert.match(modal.innerHTML, /访问令牌|Access token/);
    assert.match(modal.innerHTML, /Google AI Ultra/);
    view.dialog(action, { ...fields, id: 'google-ai-ultra', notice: undefined });
    assert.doesNotMatch(modal.innerHTML, /Google AI Ultra/);
    view.dialog(action, { ...fields, id: 'github-copilot', credentialType: 'key' });
    assert.match(modal.innerHTML, /API key/i);
  }
});

test('authorization displays only the offered methods, uses the clicked one and distinguishes code entry from a domain', async () => {
  const { createView } = await import('/ui.js');
  const events = [];
  const view = createView((...event) => events.push(event));
  view.authorize({ prompt: { kind: 'method', methods: ['browser', 'deviceCode'] } });
  assert.match(modal.innerHTML, /value="browser"/);
  assert.match(modal.innerHTML, /value="deviceCode"/);
  assert.doesNotMatch(modal.innerHTML, /value="copyCode"/);
  assert.deepEqual(events, []);
  const form = new HTMLFormElement('answerAuthorization');
  form.elements = [{ name: 'kind', value: 'method' }];
  const submitter = Object.assign(new HTMLButtonElement(), { value: 'deviceCode' });
  modal.listeners.submit({ preventDefault() {}, target: form, submitter });
  assert.deepEqual(events, [['submit', { intent: 'answerAuthorization', fields: { kind: 'method', value: 'deviceCode' } }]]);
  const question = { prompt: { kind: 'enterpriseDomain', defaultDomain: 'default.test' } };
  view.authorize(question);
  assert.match(modal.innerHTML, /default\.test/);
  assert.doesNotMatch(modal.innerHTML, / required/);
  modal.innerHTML = 'editing';
  view.authorize(question);
  assert.equal(modal.innerHTML, 'editing');
  view.authorize({ prompt: { kind: 'copyCode' }, url: 'https://example.org/' });
  assert.match(modal.innerHTML, /type="password"/);
  assert.match(modal.innerHTML, /授权码|Authorization code/);
});

test('the add button follows the provider capability and the active model group', async t => {
  const { createView } = await import('/ui.js');
  const catalog = new Control();
  const main = new Control();
  main.querySelector = () => catalog;
  t.mock.method(document, 'querySelector', selector => selector === '#provider-content' ? main : new Control());
  const view = createView(async () => {});
  for (const [group, canAddModel, visible] of [['chat', false, false], ['chat', true, true], ['image', true, false]]) {
    view.render({ current: { id: 'example', name: 'Example', canAddModel }, group, groups: [], models: [] }, 'catalog');
    assert.equal(catalog.innerHTML.includes('data-action="addModel"'), visible);
  }
});

test('model information and switches are visible without expanding a row', async t => {
  const { createView } = await import('/ui.js');
  const catalog = new Control();
  const main = new Control();
  main.querySelector = () => catalog;
  t.mock.method(document, 'querySelector', selector => selector === '#provider-content' ? main : new Control());
  const events = [];
  const view = createView(async (...event) => { events.push(event); });
  const model = { name: 'Example', id: 'test/id', input: ['text', 'image'], thinking: ['low', 'high'], enabled: true, manual: true };
  view.render({ current: { id: 'example', name: 'Example', connection: null, key: true }, group: 'chat', groups: [], models: [model] }, 'catalog');
  assert.doesNotMatch(catalog.innerHTML, /role="switch"/);
  assert.match(catalog.innerHTML, /aria-label="连接并启用 Example"/);
  view.render({ current: { id: 'example', name: 'Example', connection: 'key' }, group: 'chat', groups: [], models: [model] }, 'catalog');
  assert.doesNotMatch(catalog.innerHTML, /<details|<summary/);
  assert.match(catalog.innerHTML, /<code>test\/id<\/code>/);
  assert.match(catalog.innerHTML, /Text \/ Image|文字 \/ 图片/);
  assert.match(catalog.innerHTML, />High<|>高</);
  assert.match(catalog.innerHTML, /role="switch"[^>]*checked/);
  assert.match(catalog.innerHTML, /data-action="editModel"/);
  assert.match(catalog.innerHTML, /data-action="dropModel"/);
  const target = Object.assign(new HTMLInputElement(), { dataset: { modelId: model.id }, checked: false });
  await main.listeners.change({ target });
  assert.deepEqual(events, [['toggleModel', { modelId: 'test/id', enabled: false }]]);
});

test('a failed switch restores the previous state without reloading the catalog', async t => {
  const catalog = new Control();
  const main = new Control();
  main.querySelector = () => catalog;
  const notice = new Control();
  t.mock.method(document, 'querySelector', selector => selector === '#provider-content' ? main : notice);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push([path, options.body && JSON.parse(options.body)]);
    if (options.method) return Response.json({ error: 'storage' }, { status: 400 });
    const model = { id: 'demo', name: 'Demo', type: 'chat', input: ['text'], thinking: [], enabled: true };
    return Response.json([{ id: 'test', name: 'Test', connection: 'key', models: [model] }]);
  });
  await import('../source/frontend/app.js?switch');
  await setImmediate();
  // The popup starts at the provider directory; open a detail before toggling.
  const oldElement = globalThis.Element;
  globalThis.Element = Control;
  t.after(() => { globalThis.Element = oldElement; });
  const provider = Object.assign(new HTMLButtonElement(), {
    dataset: { action: 'provider', value: 'test' }, closest() { return this; },
  });
  document.listeners.click({ target: provider });
  const target = Object.assign(new HTMLInputElement(), { dataset: { modelId: 'demo' }, checked: false });
  await main.listeners.change({ target });
  assert.deepEqual(requests, [
    ['/api/catalog', undefined],
    ['/api/models/enable', { provider: 'test', type: 'chat', modelId: 'demo', enabled: false }],
  ]);
  assert.match(catalog.innerHTML, /role="switch"[^>]*checked/);
  assert.equal(target.ariaBusy, 'false');
});

test('going back restores a form draft; cancel discards it and returns to the directory scroll position', async t => {
  const main = new Control(), form = new Control(), pane = new Control(), settings = new Control();
  const status = new Control();
  const input = Object.assign(new HTMLInputElement(), { value: '' });
  form.querySelectorAll = selector => selector.startsWith('input') ? [input] : [];
  const nodes = { '#provider-content': main, '#provider-form': form, '#prefs': pane, '#settings': settings, '#save-state': status };
  t.mock.method(document, 'querySelector', selector => nodes[selector] ?? new Control());
  const oldElement = globalThis.Element;
  globalThis.Element = Control;
  t.after(() => { globalThis.Element = oldElement; });
  const { createView } = await import('/ui.js');
  const view = createView(async () => {});
  pane.scrollTop = 360;
  view.dialog('custom', null, '');
  input.value = 'Unfinished';
  form.listeners.input();
  assert.equal(status.textContent, '未保存');
  let prevented = false;
  settings.listeners.cancel({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.equal(pane.scrollTop, 360);
  input.value = '';
  view.dialog('custom', null, '');
  assert.equal(input.value, 'Unfinished');
  const cancel = Object.assign(new HTMLButtonElement(), { dataset: { action: 'cancel' }, closest() { return this; } });
  document.listeners.click({ target: cancel });
  input.value = '';
  view.dialog('custom', null, '');
  assert.equal(input.value, '');
});

test('refresh after saving keeps the provider and model filters independent', async t => {
  const main = new Control(), settings = new Control(), pane = new Control(), form = new Control();
  const nodes = { '#provider-content': main, '#provider-form': form, '#prefs': pane, '#settings': settings };
  main.querySelector = selector => ['.models', '.model-head', '.add-model', '.directory'].includes(selector) ? new Control() : null;
  t.mock.method(document, 'querySelector', selector => nodes[selector] ?? new Control());
  const oldElement = globalThis.Element;
  globalThis.Element = Control;
  t.after(() => { globalThis.Element = oldElement; });
  const model = { id: 'demo', name: 'Demo', type: 'chat', input: ['text'], thinking: [], enabled: false };
  t.mock.method(globalThis, 'fetch', async (path, options) => options.method
    ? Response.json({ id: 'test' })
    : Response.json([{ id: 'test', name: 'Test', connection: 'key', models: [model] }]));
  await import('../source/frontend/app.js?restore');
  await setImmediate();
  const filter = value => document.listeners.input({ target: Object.assign(new HTMLInputElement(), { dataset: { search: 'filter' }, value }) });
  const click = (action, value = '') => document.listeners.click({
    target: Object.assign(new HTMLButtonElement(), { dataset: { action, value }, closest() { return this; } }),
  });
  filter('Test');
  click('provider', 'test');
  filter('Demo');
  pane.scrollTop = 250;
  click('addModel');
  form.listeners.submit({ preventDefault() {}, target: new HTMLFormElement('addModels') });
  await setImmediate();
  assert.match(main.innerHTML, /data-search="filter" value="Demo"/);
  assert.match(main.innerHTML, /data-model-id="demo"/);
  assert.doesNotMatch(main.innerHTML, /data-action="useModel"/);
  assert.equal(pane.scrollTop, 250);
  click('overview');
  assert.match(main.innerHTML, /data-search="filter" value="Test"/);
});

test('only the frontend maps form intents to requests; raw paths cannot be submitted', async t => {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (!options.method) return Response.json([{ id: 'demo', name: 'Demo', models: [] }]);
    writes.push([path, JSON.parse(options.body)]);
    return Response.json({ id: 'demo' });
  });
  await import('../source/frontend/app.js');
  hooks.deregister();
  await setImmediate();
  for (const [intent, path] of Object.entries({
    createProvider: 'providers/add', updateProvider: 'providers/edit', removeProvider: 'providers/remove',
    addModels: 'models/add', updateModel: 'models/edit', removeModel: 'models/remove',
    saveKey: 'key', disconnect: 'logout',
  })) {
    submit(intent);
    await setImmediate();
    assert.equal(writes.at(-1)[0], `/api/${path}`);
    assert.equal(writes.at(-1)[1].modelId, 'demo');
  }
  for (const invalid of ['models/add', 'notAnIntent', 'toString']) submit(invalid);
  await setImmediate();
  assert.equal(writes.length, 8);
});
