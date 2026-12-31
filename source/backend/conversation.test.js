import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('conversation persistence and history operations', async t => {
  const { root, cwd, requests } = await setupModel(t, undefined, {
    usage: { prompt_tokens: 1000, prompt_tokens_details: { cached_tokens: 300, cache_write_tokens: 100 }, completion_tokens: 200 },
    cost: { input: 2, output: 4, cacheRead: 1, cacheWrite: 3 },
  });
  const request = await signedIn(t, { defaultWorkspace: cwd, dataDir: root });
  const model = { provider: 'fixture', id: 'alt/model' };
  async function send(id, text, extra = {}) {
    const response = await request('/api/send', { id, text, model, ...extra });
    const events = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.equal(events.at(-1).status, 'done', JSON.stringify(events));
    return { id: events[0].id, ...events.at(-1) };
  }
  assert.equal((await request('/api/default-thinking', { level: 'invalid' })).status, 400);
  assert.equal((await request('/api/default-thinking', { level: 'high' })).status, 200);
  const settings = await (await request('/api/settings')).json();
  assert.equal(settings.defaultThinking, 'high');
  const { id, usage } = await send(null, 'first question', { thinking: settings.defaultThinking });
  assert.deepEqual(usage.tokens, { input: 600, output: 200, cacheRead: 300, cacheWrite: 100, total: 1200 });
  assert.ok(Math.abs(usage.cost - 0.0026) < 1e-10);
  assert.equal(usage.contextUsage.tokens, 1200);
  assert.equal(usage.contextUsage.percent, 1200 / usage.contextUsage.contextWindow * 100);
  assert.equal('sessionFile' in usage, false);
  assert.equal(requests.at(-1).reasoning_effort, 'high');
  assert.equal((await request('/api/rename', { id, title: '  ' })).status, 400);
  assert.equal((await request('/api/rename', { id, title: 'New title' })).status, 200);
  const { openChat } = await import('../adapter/index.ts');
  await (await openChat(cwd, id)).close();
  const list = await (await request('/api/chats')).json();
  assert.equal(list.chats.find(row => row.id === id).title, 'New title');
  const search = async query => (await request('/api/search', { query })).json();
  assert.equal((await search('new TITLE'))[0].id, id);
  const hit = (await search('first question'))[0];
  assert.equal(hit.role, 'user');
  const around = await (await request(`/api/chat?id=${id}&around=${hit.turn}`)).json();
  assert.equal(around.paging.ids[0], hit.turn);
  assert.deepEqual(around.usage.tokens, usage.tokens);
  assert.equal(around.usage.cost, usage.cost);
  await send(id, '\u94f6\u674f');
  assert.equal((await search('\u674f'))[0].id, id);
  const prompt = { enabled: true, body: 'branch-specific-context' };
  await request(`/api/prompt?scope=session&id=${id}`, prompt);
  const { token } = await (await request(`/api/upload?id=${id}&name=doc.txt`, Buffer.from('doc'),
    { 'Content-Type': 'application/octet-stream' })).json();
  const original = await send(id, 'old message', { attachments: [token] });
  const turn = original.paging.ids.at(-1);
  await send(id, 'later question');
  async function branch(turn, key, position) {
    const response = await request('/api/branch', { id, turn, position, key: key.repeat(32), title: 'edited' });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  }
  const [fork, again] = await Promise.all([branch(turn, 'a'), branch(turn, 'a')]);
  assert.equal(fork.id, again.id);
  assert.notEqual(fork.id, id);
  assert.deepEqual(fork.paging.ids, original.paging.ids.slice(0, -1));
  const edited = await send(fork.id, 'edited', { attachments: [token] });
  assert.equal(edited.messages.at(-2).attachments[0].token, token);
  assert.deepEqual(await (await request(`/api/prompt?scope=session&id=${fork.id}`)).json(), prompt);
  assert.equal(JSON.stringify(requests.at(-1)).includes('later question'), false);
  assert.equal(JSON.stringify(requests.at(-1)).includes('old message'), false);
  const count = requests.length;
  const reply = await branch(turn, 'a', 'at');
  assert.notEqual(reply.id, fork.id);
  assert.deepEqual(reply.paging.ids, original.paging.ids);
  assert.deepEqual(reply.messages, original.messages);
  assert.equal(reply.usage.tokens.total, 3 * usage.tokens.total);
  assert.equal(fork.usage.tokens.total, 2 * usage.tokens.total);
  const latest = await (await request(`/api/chat?id=${id}&limit=1`)).json();
  assert.equal(latest.usage.tokens.total, 4 * usage.tokens.total);
  assert.equal(latest.usage.contextUsage.tokens, 1200);
  assert.equal(requests.length, count);
  await (await openChat(cwd, reply.id)).close();
  const continued = await send(reply.id, 'continue');
  assert.equal(continued.messages.at(-4).attachments[0].token, token);
  assert.equal(JSON.stringify(requests.at(-1)).includes('later question'), false);
  const retry = await branch(turn, 'c', 'before');
  const regenerated = await send(retry.id, 'old message', { attachments: [token] });
  assert.equal(regenerated.messages.at(-2).attachments[0].token, token);
  assert.equal(regenerated.messages.filter(m => m.text === 'old message').length, 1);
  assert.equal((await request('/api/branch', { id, turn, title: 'invalid', position: 'bad', key: 'd'.repeat(32) })).status, 400);
  const first = await branch(hit.turn, 'b');
  assert.deepEqual(first.messages, []);
  assert.equal((await request('/api/send', {id:first.id, text:'unrelated', model, attachments:[token]})).status, 400);
  assert.equal((await send(first.id, 'replacement')).paging.ids.length, 1);
  assert.equal((await (await request(`/api/chat?id=${id}`)).json()).messages.at(-2).text, 'later question');
});
