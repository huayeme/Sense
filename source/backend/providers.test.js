import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { get } from 'node:http';
import { openProviders } from '../adapter/index.js';
import { providerService } from './providers.js';
import { openDatabase } from './database.js';
import { createSite } from './server.js';

function fixture(t) {
  const dir = mkdtempSync(join(import.meta.dirname, '../../temp/providers-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, open: () => openProviders(dir, { network: false }) };
}

const sample = { name: 'Local Demo', protocol: 'chat', url: 'http://127.0.0.1:9999/v1', modelId: 'demo/chat' };

test('the installed SDK supplies the catalog and all key login forms work offline', async t => {
  const { open, dir } = fixture(t);
  const adapter = await open();
  const catalog = await adapter.catalog();
  assert.equal(catalog.length, 44);
  assert.equal(catalog.flatMap(p => p.models).length, 1981);
  assert.equal(catalog.filter(p => p.oauth).length, 10);
  const keys = catalog.filter(p => p.key);
  assert.equal(keys.length, 42);
  assert.ok(keys.every(p => p.credentialType === 'key' || p.credentialType === 'token'));
  assert.deepEqual(keys.filter(p => p.credentialType === 'token').map(p => p.id).sort(), ['amazon-bedrock', 'github-copilot']);
  assert.deepEqual(catalog.filter(p => p.notice).map(p => [p.id, p.notice]), [['google-ai-ultra', 'googleTerms']]);
  for (const p of keys) {
    await adapter.setKey(p.id, { key: 'test-secret-one', account: 'account', gateway: 'gateway', resource: 'test' });
  }
  await adapter.setKey('deepseek', { key: 'test-secret-two' });
  await adapter.close();
  const restored = await open();
  const after = await restored.catalog();
  assert.equal(after.filter(p => p.connection === 'key').length, 42);
  assert.doesNotMatch(JSON.stringify(after), /test-secret/);
  const authPath = join(dir, 'auth.json');
  assert.equal(statSync(authPath).mode & 0o777, 0o600);
  const stored = JSON.parse(readFileSync(authPath));
  assert.equal(stored.deepseek.key, 'test-secret-two');
  assert.equal(stored['cloudflare-ai-gateway'].env.CLOUDFLARE_GATEWAY_ID, 'gateway');
  await restored.logout('deepseek');
  assert.equal(JSON.parse(readFileSync(authPath)).deepseek, undefined);
  await restored.close();
});

test('chat model creation requires an effective protocol and URL, not a credential', async t => {
  const { open, dir } = fixture(t);
  const service = providerService(await open());
  t.after(() => service.close());
  const req = service.request;
  const catalog = await req('catalog', {});
  assert.deepEqual(catalog.filter(p => !p.canAddModel).map(p => p.id).sort(), ['azure', 'typesafe']);
  const input = { provider: 'azure', models: [{ modelId: 'example' }] };
  await assert.rejects(req('models/add', input), /modelConfigRequired/);
  assert.equal(existsSync(join(dir, 'models.json')), false);

  await req('key', { provider: 'azure', key: 'dummy-key', resource: 'example' });
  const azure = async () => (await req('catalog', {})).find(p => p.id === 'azure');
  assert.equal((await azure()).canAddModel, true);
  await req('logout', { provider: 'azure' });
  assert.equal((await azure()).canAddModel, true);
  await req('models/add', input);
  assert.ok((await azure()).models.some(m => m.manual && m.id === 'example'));

  const { id } = await req('providers/add', sample);
  await req('models/remove', { provider: id, modelId: sample.modelId });
  assert.equal((await req('catalog', {})).find(p => p.id === id).canAddModel, true);
  await req('models/add', { provider: id, modelId: 'replacement' });
});

test('custom providers and manual chat models survive restart, never override built-ins', async t => {
  const { open, dir } = fixture(t);
  const service = providerService(await open());
  const req = service.request;
  const { id } = await req('providers/add', { ...sample, key: 'dummy-secret' });
  assert.doesNotMatch(readFileSync(join(dir, 'models.json'), 'utf8'), /dummy-secret/);
  await assert.rejects(req('providers/add', sample), /duplicate/);
  await assert.rejects(req('providers/add', { ...sample, name: 'DeepSeek' }), /duplicate/);
  await assert.rejects(req('models/add', { provider: 'deepseek', modelId: 'deepseek-flash' }), /duplicate/);
  await assert.rejects(req('models/remove', { provider: 'deepseek', modelId: 'deepseek-flash' }), /readonly/);
  await assert.rejects(req('providers/remove', { provider: 'openai' }), /readonly/);
  await req('models/add', { provider: id, modelId: 'second', displayName: 'Example', images: true, reasoning: true, contextWindow: 32768 });
  await req('models/add', { provider: 'deepseek', modelId: 'extra' });
  await service.close();
  const second = providerService(await open());
  const all = await second.request('catalog', {});
  const custom = all.find(p => p.id === id);
  assert.equal(custom.connection, 'key');
  assert.equal(custom.models.length, 2);
  assert.ok(custom.models.every(m => m.type === 'chat' && m.manual));
  assert.deepEqual(custom.models[1].input, ['text', 'image']);
  assert.equal(custom.models[1].context, 32768);
  assert.equal(custom.models[1].name, 'Example');
  assert.ok(custom.models[1].thinking.length > 1);
  await second.request('models/remove', { provider: 'deepseek', modelId: 'extra' });
  await second.request('models/remove', { provider: id, modelId: 'second' });
  await second.request('providers/remove', { provider: id });
  assert.equal((await second.request('catalog', {})).length, 44);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'auth.json'))), {});
  await second.close();
});

test('HTTP serves only application assets, rejects cross-origin writes and unsafe values', async t => {
  const { open } = fixture(t);
  const site = createSite(await open());
  site.server.listen(0, '127.0.0.1');
  await once(site.server, 'listening');
  t.after(() => site.close());
  const base = `http://127.0.0.1:${site.server.address().port}`;
  const post = (action, body, origin = base) => fetch(`${base}/api/${action}`, {
    method: 'POST', headers: { origin, 'X-Sense': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  for (const file of ['/', '/app.js', '/ui.js', '/dropdown.js', '/style.css', '/i18n.js', '/icons/anthropic.svg']) {
    assert.equal((await fetch(base + file)).status, 200);
  }
  const styles = await (await fetch(`${base}/fonts.css`)).text();
  for (const face of ['inter', 'jetbrains-mono']) {
    const path = `/fonts/${face}-latin-wght-normal.woff2`;
    assert.ok(styles.includes(path));
    const font = await fetch(base + path);
    assert.equal(font.status, 200);
    assert.equal(font.headers.get('content-type'), 'font/woff2');
    assert.equal(Buffer.from(await font.arrayBuffer()).toString('ascii', 0, 4), 'wOF2');
  }
  for (const file of ['/agent/auth.json', '/config.json', '/source/backend/server.js', '/icons/../agent/auth.json', '/fonts/LICENSE']) {
    assert.equal((await fetch(base + file)).status, 404);
  }
  assert.equal((await post('providers/add', sample, 'https://example.org')).status, 403);
  for (const key of ['!command', '$TOKEN', '${VALUE}', '  ', 'x\ny']) {
    assert.equal((await post('key', { provider: 'anthropic', key })).status, 400);
  }
  for (const url of ['file:///tmp', 'https://a:b@example.com', 'https://example.com/?key=abc']) {
    assert.equal((await post('providers/add', { ...sample, url })).status, 400);
  }
  const response = await post('providers/add', sample);
  assert.equal(response.status, 200);
  const provider = (await response.json()).id;
  assert.equal((await post('key', { provider, key: 'not-a-real-credential' })).status, 200);
  const catalog = await (await fetch(`${base}/api/catalog`)).json();
  assert.doesNotMatch(JSON.stringify(catalog), /not-a-real-credential/);
  assert.equal(catalog.find(p => p.id === provider).connection, 'key');
});

test('accept the actual destination IP but not a forged Host on another interface', async t => {
  const site = createSite({ catalog: async () => [], close() {} });
  // Exercise the destination-IP check without exposing the test server to the LAN.
  site.server.listen(0, '127.0.0.2');
  await once(site.server, 'listening');
  t.after(() => site.close());
  const port = site.server.address().port;
  const url = `http://127.0.0.2:${port}`;
  assert.equal((await fetch(`${url}/api/catalog`, { headers: { origin: url } })).status, 200);
  for (const host of ['localhost', '127.0.0.1', 'example.org']) {
    const [res] = await once(get(url, { headers: { host: `${host}:${port}` } }), 'response');
    res.resume();
    assert.equal(res.statusCode, 403);
  }
});

test('OAuth bridge handles manual callback, device code, cancellation and exclusive tickets', async () => {
  const service = providerService({
    async oauth(id, { signal, notify, prompt }) {
      notify({ url: 'https://example.org/auth', code: 'DEMO' });
      assert.equal(await prompt({ kind: 'manual' }, signal), 'callback');
    },
    async close() {},
  });
  const start = () => service.request('oauth/start', { provider: 'demo' });
  const first = await start();
  assert.equal(first.code, 'DEMO');
  assert.equal(first.prompt.kind, 'manual');
  await assert.rejects(start(), /busy/);
  await assert.rejects(service.request('oauth/status', { ticket: 'wrong' }), /expired/);
  await service.request('oauth/answer', { ticket: first.ticket, kind: 'manual', value: 'callback' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(first.status, 'done');
  assert.equal(first.url, undefined);
  const second = await start();
  await service.request('oauth/cancel', { ticket: second.ticket });
  assert.equal(second.status, 'expired');
  await service.close();
});

test('SDK login asks before choosing a method or enterprise host, without sending a real request', async t => {
  const adapter = await fixture(t).open();
  t.after(() => adapter.close());
  const destinations = [];
  t.mock.method(globalThis, 'fetch', async url => {
    destinations.push(new URL(url));
    throw new Error('offline');
  });
  for (const [id, choice, target] of [
    ['openai-codex', 'deviceCode', '/api/accounts/deviceauth/usercode'],
    ['radius', 'deviceCode', '/v1/oauth/device'],
    ['github-copilot', 'company.ghe.com', 'company.ghe.com'],
    ['github-copilot', '', 'github.com'],
    ['anthropic', 'copyCode', null],
  ]) {
    const questions = [];
    const controller = new AbortController();
    await assert.rejects(adapter.oauth(id, {
      signal: controller.signal, notify() {},
      async prompt(question) {
        questions.push(question);
        if (question.kind === 'copyCode') { controller.abort(); throw controller.signal.reason; }
        return choice;
      },
    }));
    const domain = id === 'github-copilot';
    assert.deepEqual(questions[0], domain ? { kind: 'enterpriseDomain', defaultDomain: 'github.com' }
      : { kind: 'method', methods: ['browser', choice] });
    if (target) {
      const url = destinations.shift();
      assert.equal(domain ? url.hostname : url.pathname, target);
    } else assert.deepEqual(questions[1], { kind: 'copyCode' });
    assert.equal(destinations.length, 0);
  }
});

test('OAuth keeps invalid answers pending, rejects stale steps and accepts an explicit blank domain', async t => {
  const received = [];
  const service = providerService({
    async oauth(id, { signal, prompt }) {
      if (id === 'enterprise') {
        received.push(await prompt({ kind: 'enterpriseDomain', defaultDomain: 'company.test' }, signal));
      } else {
        received.push(await prompt({ kind: 'method', methods: ['browser', 'copyCode'] }, signal));
        received.push(await prompt({ kind: 'copyCode' }, signal));
      }
    },
    async close() {},
  });
  t.after(() => service.close());
  const start = provider => service.request('oauth/start', { provider });
  const answer = ({ ticket }, kind, value) => service.request('oauth/answer', { ticket, kind, value });
  const login = await start('methods');
  await assert.rejects(answer(login, 'method', 'deviceCode'), /invalid/);
  assert.equal(login.prompt.kind, 'method');
  await answer(login, 'method', 'copyCode');
  await assert.rejects(answer(login, 'method', 'browser'), /expired/);
  assert.equal(login.prompt.kind, 'copyCode');
  await answer(login, 'copyCode', 'demo-secret');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(login.status, 'done');
  assert.doesNotMatch(JSON.stringify(login), /demo-secret/);
  const enterprise = await start('enterprise');
  for (const invalid of ['http://example.org', 'bad domain', 'a@b.org', 'https://a.org/path']) {
    await assert.rejects(answer(enterprise, 'enterpriseDomain', invalid), /invalidDomain/);
  }
  await answer(enterprise, 'enterpriseDomain', 'https://Example.org/');
  await new Promise(resolve => setImmediate(resolve));
  await answer(await start('enterprise'), 'enterpriseDomain', '');
  assert.deepEqual(received, ['copyCode', 'demo-secret', 'example.org', '']);
});

test('OAuth catalogs use the account-specific SDK filters without exposing credentials', async t => {
  const { open, dir } = fixture(t);
  const mock = { type: 'oauth', access: 'not-real', refresh: 'not-real', expires: Date.now() + 3600000 };
  writeFileSync(join(dir, 'auth.json'), JSON.stringify({
    openai: mock,
    'github-copilot': { ...mock, availableModelIds: ['claude-fable-5.1'], availableClassifierModelIds: [] },
  }));
  const adapter = await open();
  const providers = await adapter.catalog();
  assert.doesNotMatch(JSON.stringify(providers), /not-real/);
  assert.deepEqual(providers.find(p => p.id === 'github-copilot').models.map(m => m.id), ['claude-fable-5.1']);
  assert.ok(providers.find(p => p.id === 'openai').models.every(m => m.type === 'chat'));
  await adapter.logout('openai');
  assert.ok((await adapter.catalog()).find(p => p.id === 'openai').models.some(m => m.type === 'classifier'));
  await adapter.close();
});

test('all compatible API formats support local definitions without storing a real key', async t => {
  const { open } = fixture(t);
  const service = providerService(await open());
  for (const protocol of ['chat', 'messages', 'responses', 'gemini']) {
    const { id } = await service.request('providers/add', { ...sample, name: protocol, protocol });
    const local = (await service.request('catalog', {})).find(p => p.id === id);
    assert.equal(local.connection, 'local');
    assert.equal(local.models[0].id, sample.modelId);
  }
  await service.close();
});

test('first and subsequent models share settings; manual edits preserve identity and optional defaults across restarts', async t => {
  const { open } = fixture(t);
  const service = providerService(await open());
  const req = service.request;
  const settings = { displayName: 'Test model', images: true, reasoning: true, contextWindow: 32768, maxTokens: 4096 };
  const { id: provider } = await req('providers/add', { ...sample, ...settings });
  await req('models/add', { provider, modelId: 'second', ...settings });
  const custom = (await req('catalog', {})).find(p => p.id === provider);
  assert.deepEqual(custom.models.map(m => m.settings), [settings, settings]);
  const edit = { provider, originalId: sample.modelId, modelId: 'renamed', images: false, reasoning: true };
  await assert.rejects(req('models/edit', { ...edit, modelId: 'second' }), /duplicate/);
  await assert.rejects(req('models/edit', { ...edit, contextWindow: 0 }), /invalid/);
  await assert.rejects(req('models/edit', { ...edit, provider: 'deepseek', originalId: 'deepseek-flash' }), /readonly/);
  await req('models/edit', edit);
  await req('models/add', { provider: 'deepseek', modelId: 'extra' });
  const extra = { provider: 'deepseek', originalId: 'extra', modelId: 'extra', ...settings };
  await assert.rejects(req('models/edit', { ...extra, modelId: 'deepseek-flash' }), /duplicate/);
  await req('models/edit', extra);
  await service.close();
  const restored = await open();
  t.after(() => restored.close());
  const catalog = await restored.catalog();
  const models = catalog.find(p => p.id === provider).models;
  assert.deepEqual(models.map(m => m.id), ['renamed', 'second']);
  assert.equal(models[0].settings.contextWindow, undefined);
  assert.equal(models[0].settings.maxTokens, undefined);
  assert.equal(models[0].settings.displayName, undefined);
  assert.deepEqual(models[0].input, ['text']);
  assert.ok(models[0].thinking.length > 1);
  assert.deepEqual(catalog.find(p => p.id === 'deepseek').models.find(m => m.id === 'extra').settings, settings);
});

test('only custom providers are editable; changing endpoints disconnects a stored key and preserves models', async t => {
  const { open, dir } = fixture(t);
  const service = providerService(await open());
  const req = service.request;
  const { id: provider } = await req('providers/add', { ...sample, key: 'dummy-secret' });
  const get = async () => (await req('catalog', {})).find(p => p.id === provider);
  const edit = { provider, name: 'Renamed', protocol: 'messages', url: sample.url + '/' };
  await assert.rejects(req('providers/edit', { ...edit, provider: 'deepseek' }), /readonly/);
  await assert.rejects(req('providers/edit', { ...edit, name: 'DeepSeek', url: 'https://example.com' }), /duplicate/);
  await assert.rejects(req('providers/edit', { ...edit, url: 'file:///example' }), /invalidUrl/);
  await req('providers/edit', edit);
  assert.equal((await get()).connection, 'key');
  assert.doesNotMatch(JSON.stringify(await get()), /dummy-secret/);
  const url = 'https://new.example.com/v1';
  await req('providers/edit', { ...edit, url });
  assert.equal((await get()).connection, null);
  assert.doesNotMatch(readFileSync(join(dir, 'auth.json'), 'utf8'), /dummy-secret/);
  await service.close();
  const restored = await open();
  t.after(() => restored.close());
  const p = (await restored.catalog()).find(p => p.id === provider);
  assert.equal(p.name, edit.name);
  assert.equal(p.protocol, edit.protocol);
  assert.equal(p.url, url);
  assert.equal(p.connection, null);
  assert.deepEqual(p.models.map(m => m.id), [sample.modelId]);
});

test('batch creation and append persist every model in order with independent settings', async t => {
  const { open } = fixture(t);
  const service = providerService(await open());
  const { name, url, protocol } = sample;
  const models = [
    { modelId: 'first', displayName: 'First', images: true, contextWindow: 8192 },
    { modelId: 'second', reasoning: true, maxTokens: 2048 },
  ];
  const { id: provider } = await service.request('providers/add', { name, url, protocol, models });
  await service.request('models/add', { provider, models: [{ modelId: 'third' }, { modelId: 'fourth', images: true }] });
  await service.close();
  const restored = await open();
  t.after(() => restored.close());
  const saved = (await restored.catalog()).find(p => p.id === provider).models;
  assert.deepEqual(saved.map(m => m.id), ['first', 'second', 'third', 'fourth']);
  assert.deepEqual(saved.map(m => m.settings.images), [true, false, false, true]);
  assert.deepEqual(saved.map(m => m.settings.reasoning), [false, true, false, false]);
  assert.equal(saved[0].name, 'First');
  assert.equal(saved[0].context, 8192);
  assert.equal(saved[1].maxOutput, 2048);
});

test('invalid and duplicate batch entries never partially save providers, credentials or models', async t => {
  const { open, dir } = fixture(t);
  const service = providerService(await open());
  t.after(() => service.close());
  const { request } = service;
  const first = { modelId: 'first' };
  for (const models of [[], [first, null], [first, { modelId: 'bad', maxTokens: -1 }], [first, { modelId: ' first ' }]]) {
    await assert.rejects(request('providers/add', { ...sample, key: 'dummy-key', models }), /invalid|duplicate/);
  }
  assert.equal((await request('catalog', {})).some(p => p.custom), false);
  const { id: provider } = await request('providers/add', sample);
  const path = join(dir, 'models.json');
  const initial = readFileSync(path, 'utf8');
  await assert.rejects(request('models/add', { provider, models: [first, first] }), /duplicate/);
  await assert.rejects(request('models/add', { provider, models: [first, { modelId: sample.modelId }] }), /duplicate/);
  await assert.rejects(request('models/add', { provider: 'deepseek', models: [first, { modelId: 'deepseek-flash' }] }), /duplicate/);
  await assert.rejects(request('models/add', { provider, models: [first, { modelId: ' ' }] }), /invalid/);
  assert.equal(readFileSync(path, 'utf8'), initial);
  assert.doesNotMatch(readFileSync(join(dir, 'auth.json'), 'utf8'), /dummy-key/);
});

test('model switches default off, persist in Sense and distinguish provider and model type', async t => {
  const { dir } = fixture(t);
  const models = ['chat', 'image', 'classifier'].map(type => ({ id: 'shared', type }));
  const adapter = { catalog: async () => ['a', 'b'].map(id => ({ id, models })), async close() {} };
  let service = providerService(adapter, dir);
  const enabled = async () => (await service.request('catalog', {})).flatMap(p =>
    p.models.filter(m => m.enabled).map(m => `${p.id}:${m.type}`));
  const select = { provider: 'a', type: 'image', modelId: 'shared', enabled: true };
  const set = values => service.request('models/enable', { ...select, ...values });
  assert.deepEqual(await enabled(), []);
  await assert.rejects(set({ enabled: 'true' }), /invalid/);
  await assert.rejects(set({ type: 'unknown' }), /invalid/);
  await assert.rejects(set({ modelId: 'missing' }), /unknown/);
  await assert.rejects(set({ provider: 'missing' }), /unknown/);
  await set({});
  await set({});
  await set({ provider: 'b', type: 'classifier' });
  await service.close();
  service = providerService(adapter, dir);
  t.after(() => service.close());
  assert.deepEqual(await enabled(), ['a:image', 'b:classifier']);
  await set({ enabled: false });
  assert.deepEqual(await enabled(), ['b:classifier']);
  assert.equal(existsSync(join(dir, 'database', 'sense.db')), true);
  assert.equal(existsSync(join(dir, 'models.json')), false);
});

test('manual model edits preserve selections, removal clears them, switching never writes Pi config', async t => {
  const { dir, open } = fixture(t);
  const service = providerService(await open(), dir);
  t.after(() => service.close());
  const req = service.request;
  const { id: provider } = await req('providers/add', sample);
  const selected = async () => (await req('catalog', {})).find(p => p.id === provider).models.filter(m => m.enabled);
  const path = join(dir, 'models.json');
  const before = readFileSync(path, 'utf8');
  await req('models/enable', { provider, modelId: sample.modelId, type: 'chat', enabled: true });
  assert.equal(readFileSync(path, 'utf8'), before);
  const modelId = 'renamed';
  await req('models/edit', { provider, originalId: sample.modelId, modelId });
  assert.deepEqual((await selected()).map(m => m.id), [modelId]);
  await req('models/remove', { provider, modelId });
  await req('models/add', { provider, modelId });
  assert.deepEqual(await selected(), []);
  await req('models/enable', { provider, modelId, type: 'chat', enabled: true });
  await req('providers/remove', { provider });
  const db = openDatabase(dir);
  try { assert.equal(db.prepare('SELECT COUNT(*) AS n FROM enabled_models').get().n, 0); }
  finally { db.close(); }
});

test('the home page serves local assets, exposes only the workspace path, and isolates diagram rendering', async t => {
  const {open}=fixture(t);
  const site=createSite(await open(),undefined,'./data/workspace');
  site.server.listen(0,'127.0.0.1');
  await once(site.server,'listening');
  t.after(()=>site.close());
  const base=`http://127.0.0.1:${site.server.address().port}`;
  const home=await fetch(base);
  const page=await home.text();
  assert.match(page,/id="composer"/);
  assert.match(page,/<dialog id="settings"/);
  assert.doesNotMatch(page,/示例项目|阅读周报|模拟授权|<script>/);
  assert.match(home.headers.get('content-security-policy'),/script-src 'self';/);
  for(const path of [...Array.from(page.matchAll(/(?:src|href)="(\/[^" ]+)"/g),m=>m[1]),'/providers.js','/common.js','/home.js','/activities.js','/markdown.js','/diagram.js','/mermaid.min.js','/katex/fonts/KaTeX_Main-Regular.woff2']){
    const res=await fetch(base+path);assert.equal(res.status,200,path);await res.arrayBuffer();
  }
  const diagram=await fetch(base+'/diagram.html');
  assert.match(diagram.headers.get('content-security-policy'),/sandbox allow-scripts$/);
  assert.deepEqual(await (await fetch(base+'/api/workspace')).json(),{path:'./data/workspace'});
  for(const path of ['/vendor/mermaid/LICENSE','/node_modules/marked/package.json','/temp/sense-preview.html','/katex/fonts/LICENSE'])assert.equal((await fetch(base+path)).status,404);
});
