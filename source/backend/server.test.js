import assert from 'node:assert/strict';
import test from 'node:test';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';
import { fixture } from '../../tests/i18n/index.js';

test('authenticated requests still isolate server files, diagrams and provider secrets', async t => {
  const { root, cwd, requests } = await setupModel(t);
  const request = await signedIn(t, { defaultWorkspace: cwd, dataDir: root });
  for (const path of ['/adapter/index.js', '/backend/server.js', '/package.json', '/data/workspace/file.txt']) {
    assert.equal((await request(path)).status, 404);
  }
  const diagram = await request('/interface/markdown/diagram.html');
  assert.equal(diagram.status, 200);
  assert.match(diagram.headers.get('content-security-policy'), /sandbox allow-scripts$/);
  assert.doesNotMatch(await diagram.text(), /<script src=/);
  const catalog = await request('/api/models');
  assert.equal(catalog.status, 200);
  assert.match(catalog.headers.get('cache-control'), /private/);
  const info = await catalog.json();
  assert.ok(info.providers.some(p => p.id === 'fixture' && p.connected));
  assert.doesNotMatch(JSON.stringify(info), /"(baseUrl|apiKey|headers|accessToken)":/);
  const value = { command: 'sample', env: { TEST: 'private-stdio' } };
  assert.equal((await request('/api/mcp', { action: 'add', name: 'sample', value })).status, 200);
  const mcp = await request('/api/mcp');
  assert.equal(mcp.status, 200);
  const body = await mcp.text();
  assert.match(body, /sample/);
  assert.doesNotMatch(body, /private-stdio/);
  assert.equal((await request('/api/mcp', { action: 'remove', name: 'sample' })).status, 200);
  const send = text => ({ id: null, text });
  assert.equal((await request('/api/send', send('test'), { origin: 'https://other.invalid' })).status, 403);
  const unavailable = await request('/api/send', { ...send('test'), model: { provider: 'fixture', id: 'missing' } });
  assert.equal(unavailable.status, 409);
  assert.equal(requests.length, 0);
  const failed = await request('/api/send', send('simulate-failure'));
  const stream = await failed.text();
  assert.match(stream, /SEND_FAILED/);
  assert.ok(!stream.includes(fixture.privateDetail));
});
