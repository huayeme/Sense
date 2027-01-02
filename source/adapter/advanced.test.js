import assert from 'node:assert/strict';
import { mkdir, readFile, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { project } from '../../tests/project.js';
import { agentRuntime } from './runtime.ts';

test('advanced writes fail closed and reset only owned Pi settings', async t => {
  const { root } = await project(t);
  const { agentDir } = await agentRuntime(root);
  const { readAdvanced, writeAdvanced } = await import('./advanced.ts');
  const file = join(agentDir, 'settings.json');
  const change = (key, value) => writeAdvanced({ key, value });
  const original = { defaultModel: 'local', retry: { provider: { timeoutMs: 3456 }, maxAgentDelayMs: 9000 },
    unknown: { keep: 'private-marker' }, images: { autoResize: true } };
  const raw = JSON.stringify(original);
  await writeFile(file, raw);
  for (const [key, value] of [['reset', false], ['maxRetries', -1], ['transport', 'invalid'],
    ['defaultModel', 'bad'], ['__proto__', {}]]) assert.equal(change(key, value), null);
  assert.equal(writeAdvanced({ key: 'reset', value: true, extra: true }), null);
  await mkdir(file + '.lock');
  try { assert.throws(() => change('reset', true)); } finally { await rmdir(file + '.lock'); }
  assert.equal(await readFile(file, 'utf8'), raw);
  change('maxRetries', 5);
  change('transport', 'sse');
  assert.equal(readAdvanced().maxRetries, 5);
  assert.equal(readAdvanced().transport, 'sse');
  change('reset', true);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), original);
  await writeFile(file, '{invalid');
  assert.throws(readAdvanced);
  assert.throws(() => change('reset', true));
  assert.equal(await readFile(file, 'utf8'), '{invalid');
});
