import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fixture } from '../../tests/i18n/index.js';
import { project } from '../../tests/project.js';
import { setupModel } from '../../tests/model.js';
import { i18n } from './i18n.ts';
import { agentRuntime, projectRoot } from './runtime.ts';

test(fixture.agentLinks, async t => {
  const { root } = await project(t);
  const outside = join(root, 'outside');
  const agent = join(root, 'agent');
  await mkdir(outside);
  await symlink(outside, agent, 'junction');
  await assert.rejects(agentRuntime(root), { message: i18n.agent.invalidPath(agent) });
  await rm(agent);
  await mkdir(agent);
  const auth = join(agent, 'auth.json');
  await symlink(join(outside, 'auth.json'), auth);
  await assert.rejects(agentRuntime(root), { message: i18n.agent.invalidPath(auth) });
  assert.deepEqual(await readdir(outside), []);
});

test(fixture.piIsolation, async t => {
  const { root } = await project(t);
  for (const path of ['adapter/i18n.ts', 'adapter/runtime.ts', 'adapter/bin']) {
    await cp(join(projectRoot, 'source', path), join(root, 'source', path), { recursive: true });
  }
  const { agentRuntime: isolated } = await import(join(root, 'source/adapter/runtime.ts'));
  await assert.rejects(isolated(), { message: i18n.agent.packageMissing });
  const host = join(root, 'host');
  await mkdir(host);
  const env = { PATH: [join(root, 'source/adapter/bin'), host].join(delimiter) };
  for (const name of ['pi', 'pi-ai']) {
    await writeFile(join(host, name), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const result = spawnSync(name, [], { env, cwd: root });
    assert.equal(result.status, 127);
  }
});

test(fixture.localRuntime, { timeout: 30000 }, async t => {
  const { root: outside } = await project(t);
  const globalDir = join(outside, '.pi', 'agent');
  const skill = join(outside, '.agents', 'skills', 'outside');
  await mkdir(globalDir, { recursive: true });
  await mkdir(skill, { recursive: true });
  const marker = fixture.globalMarker;
  await writeFile(join(skill, 'SKILL.md'), `---\nname: outside\ndescription: ${marker}\n---\n`);
  await writeFile(join(globalDir, 'AGENTS.md'), marker);
  const auth = JSON.stringify({ deepseek: { type: 'api_key', key: marker } });
  await writeFile(join(globalDir, 'auth.json'), auth);
  Object.assign(process.env, {
    HOME: outside, USERPROFILE: outside, TMPDIR: outside, TEMP: outside, TMP: outside,
    PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1', PI_TELEMETRY: '1', PI_SELF_UPDATE_COMMAND: marker,
    PI_CODING_AGENT_DIR: globalDir, PI_CODING_AGENT_SESSION_DIR: outside, PI_PACKAGE_DIR: outside,
    OPENAI_API_KEY: marker, DEEPSEEK_API_KEY: marker, ANTHROPIC_AUTH_TOKEN: marker,
  });
  const systemPath = process.env.PATH.split(delimiter);
  const { root } = await project(t);
  const dir = join(root, 'agent');
  const { sdk } = await agentRuntime(root);
  assert.deepEqual(Object.keys(process.env).filter(key => key.startsWith('PI_')).sort(),
    ['PI_CODING_AGENT_DIR', 'PI_CODING_AGENT_SESSION_DIR', 'PI_PACKAGE_DIR']);
  const { cwd, requests } = await setupModel(t, root);
  assert.equal(sdk.getAgentDir(), dir);
  const path = process.env.PATH.split(delimiter);
  assert.equal(path[0], join(projectRoot, 'source', 'adapter', 'bin'));
  assert.equal(execFileSync('pi', ['--version'], { cwd, encoding: 'utf8' }).trim(), sdk.VERSION);
  assert.ok(systemPath.filter(Boolean).every(entry => path.includes(entry)));
  assert.equal(homedir(), join(dir, 'home'));
  assert.equal(tmpdir(), join(root, 'temp'));
  assert.equal(process.env.PI_CODING_AGENT_SESSION_DIR, join(dir, 'sessions'));
  const { getCatalog, setProviderKey, createChat, setDefaultModel } = await import('./index.ts');
  const catalog = await getCatalog(cwd);
  for (const id of ['deepseek', 'openai', 'anthropic']) {
    const provider = catalog.providers.find(p => p.id === id);
    assert.equal(provider.connected, false);
    assert.equal(provider.removable, false);
    assert.ok(provider.models.every(m => !m.enabled));
  }
  await setProviderKey('deepseek', 'fixture-local-key');
  assert.match(await readFile(join(dir, 'auth.json'), 'utf8'), /fixture-local-key/);
  const deepseek = async () => (await getCatalog(cwd)).providers.find(p => p.id === 'deepseek');
  assert.equal((await deepseek()).connected, true);
  await setProviderKey('deepseek', null);
  assert.equal((await deepseek()).connected, false);
  const chat = await createChat(cwd);
  try { await chat.send(fixture.first); } finally { await chat.close(); }
  assert.ok(!JSON.stringify(requests).includes(marker));
  assert.ok((await readdir(join(dir, 'sessions'), { recursive: true })).some(name => name.endsWith('.jsonl')));
  await setDefaultModel(cwd, { provider: 'fixture', id: 'alt/model' });
  assert.equal(JSON.parse(await readFile(join(dir, 'settings.json'), 'utf8')).defaultModel, 'alt/model');
  assert.equal(await readFile(join(globalDir, 'auth.json'), 'utf8'), auth);
  assert.deepEqual((await readdir(globalDir)).sort(), ['AGENTS.md', 'auth.json']);
  assert.deepEqual((await readdir(outside)).sort(), ['.agents', '.pi']);
});
