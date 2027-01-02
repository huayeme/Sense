import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { browser } from '../../tests/access.js';
import { project, trackServer } from '../../tests/project.js';
import { fixture } from '../../tests/i18n/index.js';
import { openDatabase } from './database.ts';
import { i18n } from './i18n.ts';
import { openPreferences } from './preferences.ts';

// Exercise concurrent HTTP patches against the real preference handler and file.
// Only this handler participates; the authenticated routes are covered in access.
async function setup(t, root) {
  const db = await openDatabase(root);
  try {
    const handle = await openPreferences(root, db, () => assert.fail('unexpected model validation'));
    const site = createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      handle(req, res, url.pathname, url.searchParams).catch(error => res.destroy(error));
    });
    site.once('close', () => db.close());
    site.listen(0, '127.0.0.1');
    await once(site, 'listening');
    const close = trackServer(t, site);
    const { request } = browser(`http://127.0.0.1:${site.address().port}`);
    async function restart() {
      await close();
      return (await setup(t, root)).request;
    }
    return { request, restart };
  } catch (error) {
    db.close();
    throw error;
  }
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

test(fixture.invalidPreferences, async t => {
  const { root } = await project(t);
  const path = join(root, 'settings.json');
  const start = () => setup(t, root);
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
