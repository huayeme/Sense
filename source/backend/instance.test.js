import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from '../../tests/i18n/index.js';
import { project } from '../../tests/project.js';
import { acquireInstance } from './instance.ts';

test(fixture.instanceIsolation, async t => {
  const a = await project(t), b = await project(t);
  const release = await acquireInstance(a.root);
  try {
    const releaseOther = await acquireInstance(b.root);
    releaseOther();
  } finally { release(); }
});

test(fixture.instanceError, async t => {
  const { root } = await project(t);
  await writeFile(join(root, 'temp'), '');
  await assert.rejects(acquireInstance(root), /instance\.lock/);
});
