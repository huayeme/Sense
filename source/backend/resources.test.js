import assert from 'node:assert/strict';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';

test('project resources cannot be trusted implicitly and templates cannot overwrite files', async t => {
  const { root, cwd } = await setupModel(t);
  const project = join(cwd, '.pi');
  const skill = join(project, 'skills', 'blocked', 'SKILL.md');
  const extension = join(project, 'extensions', 'blocked.ts');
  const marker = join(root, 'executed');
  await mkdir(join(project, 'skills', 'blocked'), { recursive: true });
  await mkdir(join(project, 'extensions'));
  await mkdir(join(project, 'prompts'));
  await writeFile(skill, '---\nname: blocked\ndescription: Not trusted\n---\nprivate');
  await writeFile(extension, `import { writeFileSync } from 'node:fs';
    export default function () { writeFileSync(${JSON.stringify(marker)}, 'yes'); }`);
  await writeFile(join(project, 'prompts', 'blocked.md'), 'private');
  const dir = join(root, 'agent', 'prompts');
  const original = join(dir, 'review.md');
  await writeFile(original, 'original');
  const request = await signedIn(t, { dataDir: root, defaultWorkspace: cwd });
  for (const [kind, path] of [['skills', skill], ['extensions', extension]]) {
    assert.equal((await request(`/api/${kind}`, { path, enabled: true })).status, 404);
  }
  const send = await request('/api/send', { id: null, text: 'start' });
  const events = (await send.text()).trim().split('\n').map(JSON.parse);
  assert.equal(events.at(-1).status, 'done');
  for (const id of [null, events[0].id]) {
    const params = new URLSearchParams(id ? { id } : {});
    for (const kind of ['skills', 'extensions', 'templates']) {
      const list = await request(`/api/${kind}?${params}`);
      assert.equal(list.status, 200);
      const entries = await list.text();
      assert.doesNotMatch(entries, /blocked/);
      if (kind === 'templates') assert.match(entries, /review/);
    }
    params.set('path', join(root, 'agent', 'settings.json'));
    assert.equal((await request(`/api/skill?${params}`)).status, 404);
  }
  await assert.rejects(readFile(marker), { code: 'ENOENT' });

  const create = name => request('/api/templates', { name, markdown: 'replacement' });
  for (const name of ['../outside', '/bad', 'a\\b', '']) assert.equal((await create(name)).status, 400);
  const outside = join(root, 'outside.md');
  await writeFile(outside, 'private');
  await symlink(outside, join(dir, 'linked.md'));
  for (const name of ['review', 'linked']) assert.equal((await create(name)).status, 409);
  assert.equal(await readFile(original, 'utf8'), 'original');
  assert.equal(await readFile(outside, 'utf8'), 'private');
});
