import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('branching is idempotent, preserves the source and inherits only the selected history', async t => {
  const { root, cwd, requests } = await setupModel(t);
  const request = await signedIn(t, { defaultWorkspace: cwd, dataDir: root });
  async function send(id, text, attachments = []) {
    const response = await request('/api/send', { id, text, attachments });
    const events = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.equal(events.at(-1).status, 'done', JSON.stringify(events));
    return { id: events[0].id, ...events.at(-1) };
  }
  const { id, paging } = await send(null, 'first question');
  const prompt = { enabled: true, body: 'branch-specific-context' };
  await request(`/api/prompt?scope=session&id=${id}`, prompt);
  const { token } = await (await request(`/api/upload?id=${id}&name=doc.txt`, Buffer.from('doc'),
    { 'Content-Type': 'application/octet-stream' })).json();
  const original = await send(id, 'old message', [token]);
  const turn = original.paging.ids.at(-1);
  const latest = await send(id, 'later question');
  async function branch(turn, key, position) {
    const response = await request('/api/branch', { id, turn, position, key: key.repeat(32), title: 'edited' });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  }
  const [fork, again] = await Promise.all([branch(turn, 'a', 'before'), branch(turn, 'a', 'before')]);
  assert.equal(fork.id, again.id);
  assert.notEqual(fork.id, id);
  assert.deepEqual(fork.paging.ids, paging.ids);
  const edited = await send(fork.id, 'edited', [token]);
  assert.equal(edited.messages.at(-2).attachments[0].token, token);
  assert.deepEqual(await (await request(`/api/prompt?scope=session&id=${fork.id}`)).json(), prompt);
  assert.doesNotMatch(JSON.stringify(requests.at(-1).messages), /later question|old message/);
  const reply = await branch(turn, 'a', 'at');
  assert.notEqual(reply.id, fork.id);
  assert.deepEqual(reply.messages, original.messages);
  const first = await branch(paging.ids[0], 'b', 'before');
  assert.deepEqual(first.messages, []);
  assert.equal((await request('/api/send', { id: first.id, text: 'unrelated', attachments: [token] })).status, 400);
  assert.deepEqual((await (await request(`/api/chat?id=${id}`)).json()).messages, latest.messages);
});
