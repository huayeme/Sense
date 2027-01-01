import assert from 'node:assert/strict';
import { readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { project } from '../../tests/project.js';
import { changeMcpConfig, loadMcpConfig } from './mcp-config.ts';

test('MCP edits preserve unrelated settings and normalize legacy exposure only for the runtime', async t => {
  const { root } = await project(t);
  const path = join(root, 'mcp.json');
  const existing = { autoEnableCodemode: false, extra: 1, mcpServers: {
    'local-tools': { command: 'sample', exposure: 'codemode-deferred', toolExposure: { echo: 'codemode-deferred' } },
    malformed: { url: 'invalid' },
  } };
  await writeFile(path, '\uFEFF' + JSON.stringify(existing, null, 4));
  const { servers, errors, autoEnableCodemode } = loadMcpConfig(path);
  assert.equal(errors.length, 1);
  assert.equal(autoEnableCodemode, false);
  assert.deepEqual(servers.map(s => s.config), [{ command: 'sample', exposure: 'codemode', toolExposure: { echo: 'codemode' } }]);
  const add = name => changeMcpConfig(path, { action: 'add', name, value: { command: 'sample' } });
  assert.equal(add('local_tools'), false);
  assert.equal(add('malformed'), false);
  assert.ok(changeMcpConfig(path, { action: 'enabled', name: 'local-tools', value: false }));
  existing.mcpServers['local-tools'].enabled = false;
  assert.equal(await readFile(path, 'utf8'), JSON.stringify(existing, null, 4) + '\n');
});

test('MCP refuses invalid transport, credential and tool policies without writing', async t => {
  const { root } = await project(t);
  const path = join(root, 'mcp.json');
  const add = value => changeMcpConfig(path, { action: 'add', name: 'sample', value });
  const url = 'https://example.org/mcp';
  for (const invalid of [
    { command: 'sample', url }, { command: 'sample', args: [1] }, { url, exposure: 'unknown' },
    { url, toolExposure: { echo: 'unknown' } }, { url, auth: {} },
    { url: 'http://example.org', auth: { provider: 'fixture' } },
    { url, oauth: { clientRegistration: 'cimd', callbackUrl: 'http://localhost/other' } },
  ]) assert.equal(add(invalid), false);
  await assert.rejects(readFile(path), { code: 'ENOENT' });
  assert.ok(add({ url, auth: { provider: 'fixture' } }));
  assert.deepEqual(loadMcpConfig(path).servers[0].config.auth, { provider: 'fixture' });
});

test('MCP rejects unreadable documents and linked configuration without exposing contents', async t => {
  const { root } = await project(t);
  const path = join(root, 'mcp.json');
  const link = join(root, 'linked.json');
  const invalid = '{"secret":"private"';
  await writeFile(path, invalid);
  await symlink(path, link);
  for (const file of [path, link]) {
    const result = loadMcpConfig(file);
    assert.equal(result.errors.length, 1);
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.throws(() => changeMcpConfig(file, { action: 'add', name: 'sample', value: { command: 'sample' } }));
  }
  assert.equal(await readFile(path, 'utf8'), invalid);
});
