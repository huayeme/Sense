import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('stopping or completing compaction never rewrites visible history', { timeout: 60000 }, async t => {
  const { root, cwd, requests } = await setupModel(t);
  const path = join(root, 'agent', 'settings.json');
  const settings = JSON.parse(await readFile(path, 'utf8'));
  settings.compaction = { keepRecentTokens: 24 };
  await writeFile(path, JSON.stringify(settings));
  const request = await signedIn(t, { dataDir: root, defaultWorkspace: cwd });
  let id = null;
  async function send(text) {
    const res = await request('/api/send', { id, text, model: {provider: 'fixture', id: 'local'} });
    const events = (await res.text()).trim().split('\n').map(JSON.parse);
    assert.equal(events.at(-1).status, 'done');
    id = events[0].id;
  }
  const compact = focus => request('/api/compact', { id, focus });
  const history = async () => (await request(`/api/chat?id=${id}`)).json();
  await send('oldest-original');
  await send('recent-message'.repeat(30));
  const before = await history();
  const pending = compact('wait-for-stop');
  for (let i = 0; i < 100 && !JSON.stringify(requests.at(-1)).includes('wait-for-stop'); i++) await delay(20);
  assert.equal((await history()).compaction, true);
  assert.equal((await (await compact()).json()).code, 'BUSY');
  assert.equal((await request('/api/stop', {id})).status, 200);
  assert.equal((await (await pending).json()).status, 'stopped');
  assert.deepEqual((await history()).messages, before.messages);
  assert.equal((await (await compact()).json()).status, 'done');
  assert.deepEqual((await history()).messages, before.messages);
  await send('continue');
  assert.deepEqual((await history()).messages.slice(0, before.messages.length), before.messages);
});
