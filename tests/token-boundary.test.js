import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';

test('only atoms may reference design tokens or import their styles', () => {
  const atoms = resolve('source/interface/atoms') + sep;
  const violations = [];
  for (const entry of readdirSync('source', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    if (resolve(file).startsWith(atoms)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      const match = line.match(/--sense-[\w-]*|(?:design|color)-tokens\.css|\batoms\/styles\//);
      if (match) violations.push(`${relative('.', file)}:${index + 1} ${match[0]}`);
    });
  }
  assert.deepEqual(violations, []);
});
