import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { browser, launch } from '../../tests/access.js';
import { isolateAgent, project } from '../../tests/project.js';
import { fixture } from '../../tests/i18n/index.js';
import { openDatabase } from './database.ts';
import { i18n } from './i18n.ts';

before(isolateAgent);

async function setup(t, root) {
  const config = { defaultWorkspace: root, dataDir: root };
  const { base, code, close } = await launch(t, config);
  const client = browser(base);
  await client.state();
  assert.equal((await client.request('/api/setup', { code, password: randomUUID() })).status, 201);
  await client.state();
  async function restart() {
    await close();
    const next = await launch(t, config);
    return browser(next.base, client.cookie).request;
  }
  return { request: client.request, restart };
}

test('legacy SQLite reading modes survive migration, partial writes and restart', async t => {
  const { root } = await project(t);
  const db = await openDatabase(root);
  try {
    db.exec(`CREATE TABLE system_settings (id INTEGER PRIMARY KEY, display_name TEXT, theme TEXT, greeting INTEGER,
      thinking INTEGER CHECK(thinking IN (0, 1)), tools TEXT CHECK(tools IN ('collapsed', 'expanded'))) STRICT;
      INSERT INTO system_settings VALUES (1, 'Reader', 'dark', 0, 0, 'collapsed')`);
  } finally { db.close(); }
  const { request, restart } = await setup(t, root);
  const expected = { profile: { displayName: 'Reader' }, avatar: null,
    appearance: { theme: 'dark', greeting: false, thinking: 'off', tools: 'collapsed' } };
  assert.deepEqual(await (await request('/api/settings')).json(), expected);
  assert.equal((await request('/api/settings', { appearance: { thinking: true } })).status, 200);
  expected.appearance.thinking = 'expanded';
  const next = await restart();
  assert.deepEqual(await (await next('/api/settings')).json(), expected);
});

test('independent settings writes survive restart without reimporting a stale profile', async t => {
  const { root } = await project(t);
  const path = join(root, 'settings.json');
  const original = { profile: { displayName: 'Reader' },
    appearance: { theme: 'light', greeting: false, thinking: true, tools: 'expanded' } };
  await writeFile(path, JSON.stringify(original));
  const { request, restart } = await setup(t, root);
  await assert.rejects(readFile(path), { code: 'ENOENT' });
  const settings = await (await request('/api/settings')).json();
  assert.deepEqual(settings, { ...original, avatar: null, appearance: { ...original.appearance, thinking: 'expanded' } });
  const changes = [{ profile: { displayName: 'Author' } }, { appearance: { theme: 'dark' } }, { appearance: { tools: 'off' } }];
  await Promise.all(changes.map(async patch => assert.equal((await request('/api/settings', patch)).status, 200)));
  assert.equal((await request('/api/settings', { appearance: { theme: 'light', tools: false } })).status, 400);
  await writeFile(path, JSON.stringify(original));
  const next = await restart();
  assert.deepEqual(await (await next('/api/settings')).json(), { ...settings, profile: { displayName: 'Author' },
    appearance: { ...settings.appearance, theme: 'dark', tools: 'off' } });
  assert.equal(await readFile(path, 'utf8'), JSON.stringify(original));
});

test('reject invalid avatars without damaging the original and revoke removed content', async t => {
  const { root } = await project(t);
  const { request } = await setup(t, root);
  const avatar = 'UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoEAAQAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=';
  const saved = await (await request('/api/avatar', { avatar })).json();
  assert.ok(saved.avatar);
  const path = `/api/avatar?v=${saved.avatar}`;
  assert.equal((await request('/api/avatar', { avatar: avatar.slice(0, 40) })).status, 400);
  const image = await request(path);
  assert.equal(image.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(avatar, 'base64'));
  assert.equal((await request('/api/avatar', { avatar: null })).status, 200);
  assert.equal((await request(path)).status, 404);
  assert.equal((await request('/api/avatar')).status, 404);
});

test(fixture.invalidPreferences, async t => {
  const { root } = await project(t);
  const path = join(root, 'settings.json');
  const start = () => launch(t, { defaultWorkspace: root, dataDir: root });
  for (const content of ['{', '{}', 'null']) {
    await writeFile(path, content);
    await assert.rejects(start(), { message: i18n.settings.invalidFile(path) });
    assert.equal(await readFile(path, 'utf8'), content);
  }
  await rm(path);
  const dir = join(root, 'profile');
  await rm(dir, { recursive: true });
  await symlink(root, dir, 'junction');
  await assert.rejects(start(), { message: i18n.settings.invalidFile(dir) });
});
