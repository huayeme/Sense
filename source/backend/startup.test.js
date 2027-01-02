import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fixture } from '../../tests/i18n/index.js';
import { isolateAgent, project, trackServer } from '../../tests/project.js';
import { i18n } from './i18n.ts';
import { startSite } from './server.ts';

// Only startup integration needs Pi. Each deployment has its own config,
// lock, workspace and database, including the separate crash process.
before(isolateAgent);

const defaults = { host: '127.0.0.1', dataDir: './data', defaultWorkspace: './data/workspace' };

async function reserve() {
  const server = createServer();
  server.listen(0, defaults.host);
  await once(server, 'listening');
  return server;
}

function stop(site) {
  return new Promise(resolve => site.close(resolve));
}

async function configure(file) {
  const reservation = await reserve();
  const { port } = reservation.address();
  await stop(reservation);
  await writeFile(file, JSON.stringify({ ...defaults, port }));
  return port;
}

test(fixture.instanceRace, async t => {
  const { root, file } = await project(t);
  await configure(file);
  const results = await Promise.allSettled([startSite(root), startSite(root)]);
  for (const result of results) if (result.status === 'fulfilled') await stop(result.value);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.message, i18n.server.alreadyRunning(root));
  await stop(await startSite(root));
});

test(fixture.instanceCrash, { timeout: 30000 }, async t => {
  const { root, file } = await project(t);
  const port = await configure(file);
  const child = fork(new URL('../../tests/instance.js', import.meta.url), [root]);
  const exit = once(child, 'exit');
  try {
    const [listening] = await Promise.race([once(child, 'message'), exit]);
    assert.equal(listening, port);
    assert.notEqual(await configure(file), port);
    await assert.rejects(startSite(root), { message: i18n.server.alreadyRunning(root) });
  } finally {
    child.kill('SIGKILL');
    await exit;
  }
  await stop(await startSite(root));
});

test(fixture.configAbort, async t => {
  const { root, file } = await project(t);
  await writeFile(file, '{}');
  await assert.rejects(startSite(root), { message: i18n.config.missing('host') });
  assert.deepEqual((await readdir(root)).sort(), ['config.json', 'temp']);
  await assert.rejects(startSite(root), { message: i18n.config.missing('host') });
});

test(fixture.databaseStartup, async t => {
  const { root, file } = await project(t);
  const directory = join(root, 'storage', 'database');
  const path = join(directory, 'sense.db');
  await mkdir(directory, { recursive: true });
  await writeFile(file, JSON.stringify({ ...defaults, port: 5600, dataDir: './storage' }));
  await writeFile(path, '');
  const message = i18n.database.failed(path, i18n.database.damaged);
  await assert.rejects(startSite(root), { message });
  await assert.rejects(startSite(root), { message });
  assert.equal((await stat(path)).size, 0);
});

test(fixture.configServer, async t => {
  const { root, file } = await project(t);
  const reservation = await reserve();
  const { port } = reservation.address();
  try {
    await mkdir(join(root, 'work'));
    await writeFile(file, JSON.stringify({ ...defaults, port, defaultWorkspace: './work' }));
    await assert.rejects(startSite(root), { message: i18n.server.occupied(`${defaults.host}:${port}`) });
  } finally { await stop(reservation); }
  process.env.PORT = '0';
  process.env.SENSE_ORIGIN = 'https://other.invalid';
  process.env.SENSE_WORKSPACE = join(root, 'missing');
  t.after(() => {
    delete process.env.PORT;
    delete process.env.SENSE_ORIGIN;
    delete process.env.SENSE_WORKSPACE;
  });
  const site = await startSite(root);
  trackServer(t, site);
  assert.equal(site.address().address, defaults.host);
  assert.equal(site.address().port, port);
  const base = `http://${defaults.host}:${port}`;
  const response = await fetch(base + '/api/me', { headers: { Origin: base } });
  assert.equal(response.status, 200);
  assert.equal((await fetch(base, { headers: { Origin: 'https://other.invalid' } })).status, 403);
});
