import { signedIn } from '../../tests/access.js';
import { fixture } from '../../tests/i18n/index.js';
import test from 'node:test';
import { rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { setupModel } from '../../tests/model.js';

test(fixture.http, { timeout: 30000 }, async t => {
  const { root, cwd, requests } = await setupModel(t);
  const get = await signedIn(t, { defaultWorkspace: cwd, dataDir: root });
  const post = (path, data, origin) => get('/api/' + path, data, origin ? { origin } : {});
  const events = async response => (await response.text()).trim().split('\n').map(JSON.parse);
  const page = await get('/');
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.ok(html.includes('src="/frontend/main.js"'));
  assert.ok(html.includes('href="/interface/styles/fonts.css"'));
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
  assert.ok(scripts.includes('/frontend/marked.js'));
  for (const path of [...scripts, '/frontend/main.js', '/frontend/app.js', '/interface/styles/fonts.css',
    '/interface/components/markdown.css', '/interface/styles/katex.css', '/interface/styles/fonts/KaTeX_Main-Regular.woff2',
    '/interface/icons/providers/openai.svg']) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (path.endsWith('.svg')) assert.match(response.headers.get('content-type'), /image\/svg\+xml/);
    if (!path.endsWith('.woff2')) assert.doesNotMatch(await response.text(), /HarmonyOS_Sans_SC/);
  }
  const name = 'refresh-' + randomUUID() + '.css';
  const stylesheet = new URL('../interface/styles/' + name, import.meta.url);
  const cssPath = '/interface/styles/' + name;
  t.after(() => rm(stylesheet, { force: true }));
  for (const radius of [6, 8]) {
    const css = ':root { --r-control: ' + radius + 'px; }';
    await writeFile(stylesheet, css);
    const response = await get(cssPath);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), css);
  }
  await rm(stylesheet);
  assert.equal((await get(cssPath)).status, 404);
  const diagram = await get('/interface/components/diagram.html');
  assert.equal(diagram.status, 200);
  assert.match(diagram.headers.get('content-security-policy'), /sandbox allow-scripts$/);
  assert.doesNotMatch(await diagram.text(), /<script src=/);
  assert.equal((await get('/assets/old/frontend/main.js')).status, 404);
  assert.equal((await get('/assets/old/api/models')).status, 404);
  for (const file of ['index', 'zh-CN']) {
    const response = await get(`/interface/i18n/${file}.js`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
  }
  for (const path of ['/adapter/index.js','/backend/server.js','/package.json','/data/workspace/file.txt']) {
    assert.equal((await get(path)).status, 404);
  }
  assert.equal((await post('send', {id:null,text:fixture.hello}, 'https://other.invalid')).status, 403);
  assert.equal((await post('send', {id:null,text:' '})).status, 400);
  assert.equal((await get('/api/chat?id=missing')).status, 404);
  const catalog = await get('/api/models');
  const etag = catalog.headers.get('etag');
  assert.ok(etag);
  assert.equal(catalog.headers.get('cache-control'), 'private, no-cache');
  const check = () => get('/api/models', undefined, { 'If-None-Match': etag });
  assert.equal((await check()).status, 304);
  const info = await catalog.json();
  assert.deepEqual(info.defaultModel, { provider:'fixture', id:'local' });
  const provider = info.providers.find(p => p.id === 'fixture');
  assert.equal(provider.connected, true);
  assert.equal(provider.models.length, 2);
  assert.ok(provider.models.every(m => m.enabled));
  assert.doesNotMatch(JSON.stringify(info), /"(baseUrl|apiKey|headers|accessToken)":/);
  assert.equal((await post('provider-key', {provider:'fixture', key:'!invalid'})).status, 400);
  assert.equal((await post('default-model', {provider:'fixture', id:'missing'})).status, 400);
  const unavailable = await post('send', {id:null, text:fixture.hello, model:{provider:'fixture', id:'missing'}});
  assert.equal(unavailable.status, 409);
  assert.deepEqual(await unavailable.json(), {code:'MODEL_UNAVAILABLE'});
  assert.equal(requests.length, 0);
  assert.deepEqual((await (await get('/api/chats')).json()).chats, []);
  const receipt = async key => (await get('/api/send?key=' + key)).json();
  const firstKey = 'a'.repeat(32), stopKey = 'b'.repeat(32), failureKey = 'c'.repeat(32);
  assert.deepEqual(await receipt(firstKey), { status: 'unknown' });
  const first = await events(await post('send', {id:null,text:fixture.hello,key:firstKey}));
  const { id } = first[0];
  assert.ok(id);
  assert.deepEqual(await receipt(firstKey), { id, status: 'done' });
  assert.equal(first.filter(e => e.type === 'delta').map(e => e.text).join(''), fixture.reply);
  assert.equal(first.at(-1).status, 'done');
  assert.equal((await (await get('/api/chats')).json()).chats[0].id, id);
  const model = {provider:'fixture',id:'alt/model'};
  const again = await events(await post('send', {id,text:'again',model}));
  assert.deepEqual(again.at(-1).model, model);
  assert.equal(requests.at(-1).model, model.id);
  assert.deepEqual((await (await get('/api/models')).json()).defaultModel, info.defaultModel);
  assert.deepEqual((await (await post('default-model', model)).json()).defaultModel, model);
  assert.deepEqual((await (await check()).json()).defaultModel, model);
  assert.equal(again.at(-1).messages.length, 4);
  assert.equal((await (await get('/api/chat?id=' + id)).json()).messages.length, 4);
  const run = await post('send', {id,text:'wait-for-stop',key:stopKey});
  const reader = run.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  while (!text.includes(fixture.reply[0])) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    text += chunk.value;
  }
  await reader.cancel();
  assert.deepEqual(await receipt(stopKey), { id, status: 'running' });
  assert.deepEqual(await receipt(firstKey), { id, status: 'done' });
  const [active] = (await (await get('/api/chats')).json()).chats;
  assert.equal(active.title, fixture.hello);
  assert.equal(active.busy, true);
  assert.equal((await (await get('/api/chat?id=' + id)).json()).busy, true);
  assert.equal((await post('send', {id,text:'duplicate'})).status, 409);
  assert.equal((await post('stop', {id})).status, 200);
  assert.equal(requests.length, 3);
  const failed = await events(await post('send', {id:null,text:'simulate-failure',key:failureKey}));
  assert.deepEqual(await receipt(failureKey), { id: failed[0].id, status: 'failed' });
  assert.deepEqual(await receipt(stopKey), { id, status: 'stopped' });
  assert.deepEqual(failed.at(-1), {type:'error',code:'SEND_FAILED'});
  const denied = await events(await post('send', {id:null,text:'simulate-unauthorized'}));
  assert.deepEqual(denied.at(-1), {type:'error',code:'PROVIDER_AUTH'});
  await rm(join(root, 'agent', 'models.json'));
  const before = requests.length;
  for (const target of [null, id]) {
    const blocked = await post('send', {id:target, text:fixture.hello, model:target ? model : undefined});
    assert.equal(blocked.status, 409);
    assert.deepEqual(await blocked.json(), {code:'NO_MODEL'});
  }
  assert.equal(requests.length, before);
});
