import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createEvents } from './events.ts';
import { launch, browser } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

function listen(t, events, id, cursor = events.cursor()) {
  const res = new EventEmitter(), frames = [];
  res.writeHead = status => assert.equal(status, 200);
  res.write = line => frames.push(JSON.parse(line.slice(6)));
  res.destroy = () => { res.destroyed = true; res.emit('close'); };
  t.after(() => res.destroy());
  events.subscribe(res, new URLSearchParams({ id, cursor }));
  return { frames, res };
}

test('only selected sessions send detail; atomic snapshot includes unsaved parallel tools and no upload paths', t => {
  const events = createEvents();
  const { frames: watching, res } = listen(t, events, 'a');
  const { frames: other } = listen(t, events, 'b');
  const history = () => ({ messages: [{ role: 'user', text: 'older' }], paging: { ids: ['prev'] } });
  const run = events.begin({ id: 'a', history }, 'key', { text: 'next', files: [
    { token: 'tok', name: 'example', type: 'image/png', size: 10, path: '/private/path' },
  ] });
  run.progress({ type: 'delta', text: 'part-' });
  run.progress({ type: 'delta', text: 'one' });
  for (const id of ['fast', 'slow']) run.progress({ type: 'tool', name: 'bash', args: {}, text: '', id, status: 'running' });
  run.progress({ type: 'result', id: 'fast', text: 'output', status: 'done' });
  assert.deepEqual(watching.slice(2).map(frame => frame.seq), [1, 2, 3, 4, 5]);
  assert.deepEqual(other.map(frame => frame.type), ['sync', 'change']);
  assert.ok(!JSON.stringify(other).includes('next')); // never a follow-up prompt in a summary
  const pending = history();
  assert.deepEqual(events.snapshot('a', pending), { key: 'key', seq: 5 });
  assert.equal(pending.messages.length, 5);
  assert.equal(pending.messages[2].text, 'part-one');
  assert.equal(pending.messages[3].status, 'done');
  assert.equal(pending.messages[4].status, 'running');
  assert.equal(pending.messages[1].attachments[0].token, 'tok');
  assert.ok(!JSON.stringify(pending).includes('/private/path'));
  const page = history();
  page.paging.ids.push('saved');
  page.messages.push({ role: 'user', text: 'next' }, { role: 'assistant', text: 'part-one' });
  events.snapshot('a', page);
  assert.deepEqual(page.messages, pending.messages);
  const old = history(); old.paging.after = 'prev';
  assert.equal(events.snapshot('a', old), undefined);
  const cursor = events.cursor();
  res.destroy();
  run.progress({ type: 'result', id: 'slow', text: 'final', status: 'failed' });
  const rejoined = listen(t, events, 'a', cursor);
  assert.equal(rejoined.frames[0].seq, 6);
  assert.equal(rejoined.frames[0].active[0].key, 'key');
  run.finish('done');
  assert.equal(watching.length, 7);
  assert.equal(other.length, 3);
  assert.ok(!JSON.stringify(other).includes('output'));
  assert.equal(listen(t, events, 'b', cursor).frames[0].changes[0].status, 'done');
  assert.equal(events.snapshot('a', history()), undefined);
  assert.equal(events.active.size, 0);
  assert.equal(listen(t, events, 'a', 'prior-boot:0').frames[0].reset, true);
});

test('slow observers and stale cursors do not retain a task or an unlimited change log', t => {
  const events = createEvents();
  const { res } = listen(t, events, 'a');
  res.writableLength = 4 * 1024 * 1024;
  const old = events.cursor();
  for (let i = 0; i < 140; i++) events.begin({ id: 'a' }, String(i)).finish('done');
  assert.equal(res.destroyed, true);
  const [sync] = listen(t, events, 'a', old).frames;
  assert.equal(sync.reset, true);
  assert.deepEqual(sync.changes, []);
});

test('authenticated feed ends on logout; a detached request remains independently stoppable', { timeout: 30000 }, async t => {
  const { root, cwd, requests } = await setupModel(t);
  const { base, code } = await launch(t, { defaultWorkspace: cwd, dataDir: root });
  const a = browser(base), b = browser(base);
  const password = 'fixture-secure-login';
  await a.state(); await b.state();
  assert.equal((await a.request('/api/events')).status, 401);
  assert.equal((await a.request('/api/setup', { password, code })).status, 201);
  assert.equal((await b.request('/api/login', { password })).status, 200);
  await a.state(); await b.state();
  const { cursor } = await (await a.request('/api/chats')).json();
  const response = await a.request('/api/events?cursor=' + cursor);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const reader = response.body.getReader();
  await reader.read();
  const data = { id: null, text: 'wait-for-stop', detached: true, key: 'f'.repeat(32) };
  const ack = await a.request('/api/send', data);
  assert.equal(ack.status, 202);
  const { id } = await ack.json();
  await reader.read();
  assert.equal((await b.request('/api/send', { ...data, id })).status, 409);
  assert.equal((await a.request('/api/logout', {})).status, 200);
  await assert.rejects(reader.read());
  const query = () => b.request('/api/chat?id=' + id).then(res => res.json());
  let page = await query();
  for (let n = 0; !page.live?.seq && n < 150; n++) {
    await new Promise(resolve => setTimeout(resolve, 30));
    page = await query();
  }
  assert.equal(page.busy, true);
  assert.equal(page.live.key, data.key);
  assert.equal(page.messages.length, 2);
  assert.equal((await b.request('/api/stop', { id })).status, 200);
  assert.equal(requests.length, 1);
  assert.equal((await (await b.request('/api/send?key=' + data.key)).json()).status, 'stopped');
  assert.equal((await b.request('/api/send', { ...data, id })).status, 409);
});
