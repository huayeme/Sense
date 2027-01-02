import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fixture } from '../../tests/i18n/index.js';
import { setupModel } from '../../tests/model.js';

test('new and reopened chats isolate instructions, preserve tool history and reject concurrent sends', { timeout: 30000 }, async t => {
  const { root, cwd, requests } = await setupModel(t);
  const agent = join(root, 'agent'), project = join(cwd, '.pi');
  await mkdir(project);
  for (const dir of [agent, project]) {
    for (const name of ['SYSTEM.md', 'APPEND_SYSTEM.md']) await writeFile(join(dir, name), fixture.globalMarker);
  }
  await writeFile(join(agent, 'AGENTS.md'), fixture.globalMarker);
  await writeFile(join(root, 'CLAUDE.md'), fixture.globalMarker);
  await writeFile(join(cwd, 'AGENTS.override.md'), fixture.globalMarker);
  await writeFile(join(cwd, 'sample.txt'), fixture.hello);
  const { createChat, openChat } = await import('./index.ts');
  const chat = await createChat(cwd);
  assert.equal(await chat.send('simulate-tool', undefined, { provider: 'fixture', id: 'alt/model' }), 'done');
  const history = chat.history();
  assert.deepEqual(history.map(m => m.role), ['user', 'thinking', 'tool', 'assistant']);
  assert.equal(history[2].text, fixture.hello);
  await chat.close();
  await assert.rejects(openChat(root, chat.id), { code: 'NOT_FOUND' });
  const [a, b] = await Promise.all([openChat(cwd, chat.id), openChat(cwd, chat.id)]);
  assert.deepEqual(a.history(), history);
  const started = Promise.withResolvers();
  const run = a.send('wait-for-stop', started.resolve);
  try {
    await Promise.race([started.promise, run.then(() => assert.fail('send finished before stop'))]);
    await assert.rejects(b.send('duplicate'), { code: 'BUSY' });
    await assert.rejects(b.close(), { code: 'BUSY' });
  } finally { await a.stop(); }
  assert.equal(await run, 'stopped');
  await a.close();
  assert.ok(requests.at(-1).messages.some(message => JSON.stringify(message).includes('wait-for-stop')));
  assert.ok(!JSON.stringify(requests).includes(fixture.globalMarker));
});
