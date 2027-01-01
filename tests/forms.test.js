import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

test('settings forms do not introduce collapsible fields', () => {
  const files = [...globSync('source/interface/features/*.ts'), 'source/interface/components/index.ts'];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /(?:el|createElement)\(\s*['"]details['"]|<details\b|createDisclosure/, file);
  }
});

test('theme selection cannot change feature logic or page layout', () => {
  for (const file of globSync('source/interface/{features,components,desktop,mobile}/**/*.ts')) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /dataset\.theme|data-theme|prefers-color-scheme/, file);
  }
  for (const file of globSync('source/interface/**/*.css')) {
    const css = readFileSync(file, 'utf8');
    for (const [, declarations] of css.matchAll(/\[data-theme[^\]]*\][^{]*\{([^}]*)\}/g)) {
      for (const rule of declarations.split(';').map(line => line.trim()).filter(Boolean)) {
        assert.match(rule, /^(?:--[\w-]+|color-scheme|filter):/, `${file}: ${rule}`);
      }
    }
  }
});
