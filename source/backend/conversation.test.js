import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('conversation persistence and history operations', async t => {
  const { root, cwd, requests } = await setupModel(t);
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
  const { id } = await send(null, 'first question', { thinking: settings.defaultThinking });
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
  await send(id, '\u94f6\u674f');
  assert.equal((await search('\u674f'))[0].id, id);
});
