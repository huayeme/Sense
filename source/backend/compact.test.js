import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('Pi compaction preserves history, supports focus, cancellation and continued chat', { timeout: 60000 }, async t => {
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
    return events;
  }
  const compact = focus => request('/api/compact', { id, focus });
  const history = async () => (await request(`/api/chat?id=${id}`)).json();
  await send('oldest-original');
  assert.equal((await (await compact()).json()).code, 'NOTHING_TO_COMPACT');
  assert.equal((await compact(1)).status, 400);
  await send('recent-message'.repeat(30));
  const before = await history();
  const pending = compact('wait-for-stop');
  for (let i = 0; i < 100 && !JSON.stringify(requests.at(-1)).includes('wait-for-stop'); i++) await delay(20);
  assert.equal((await history()).compaction, true);
  assert.equal((await (await compact()).json()).code, 'BUSY');
  assert.equal((await request('/api/stop', {id})).status, 200);
  assert.equal((await (await pending).json()).status, 'stopped');
  const result = await (await compact('preserve decisions')).json();
  assert.equal(result.status, 'done');
  assert.ok(JSON.stringify(requests.at(-1).messages).includes('Additional focus: preserve decisions'));
  const after = await history();
  assert.deepEqual(after.messages, before.messages);
  assert.deepEqual(after.usage, result.usage);
  assert.equal(after.busy, false);
  assert.equal((await (await compact()).json()).code, 'ALREADY_COMPACTED');
  await send('continue');
  const context = JSON.stringify(requests.at(-1).messages);
  assert.ok(!context.includes('oldest-original') && context.includes('recent-message'));

  // Cross Pi's own threshold in a new session, without changing production defaults.
  settings.compaction.reserveTokens = after.usage.contextUsage.contextWindow;
  await writeFile(path, JSON.stringify(settings));
  id = null;
  await send('earlier');
  const events = await send('automatic'.repeat(50));
  assert.deepEqual(events.filter(event => event.type === 'compaction').map(event => event.active), [true, false]);
  assert.equal((await history()).compaction, false);
});
