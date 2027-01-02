import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

test('design references point to existing source files and tests', () => {
  const broken = [];
  for (const file of globSync('*.md')) {
    const text = readFileSync(file, 'utf8');
    for (const [, path] of text.matchAll(/(?:\]\(|`)((?:source|tests)\/[^`)#\s]+)/g)) {
      if (!existsSync(path)) broken.push(`${file}: ${path}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('settings forms do not introduce collapsible fields', () => {
  const files = globSync('source/interface/screens/{settings,advanced,models,providers,workspace,resources,mcp,prompts,templates}.tsx');
  assert.ok(files.includes('source/interface/screens/settings.tsx'));
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /createElement\(\s*['"]details['"]|<(?:details|Collapsible|Disclosure\w*|Accordion)\b/, file);
  }
});

test('theme selection cannot change feature logic or page layout', () => {
  for (const file of globSync('source/interface/{features,screens,markdown,organisms,molecules}/**/*.{ts,tsx}')) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\bsenseTheme\b|data-sense-theme|prefers-color-scheme/, file);
  }
  let selectors = 0;
  for (const file of globSync('source/interface/**/*.css')) {
    const css = readFileSync(file, 'utf8');
    // [data-sense-theme] alone scopes the token set, not a light/dark override.
    for (const [, declarations] of css.matchAll(/\[data-sense-theme\s*=[^\]]+\][^{]*\{([^}]*)\}/g)) {
      selectors++;
      for (const rule of declarations.split(';').map(line => line.trim()).filter(Boolean)) {
        assert.match(rule, /^(?:--sense-(?:surface|text|border-color|focus|accent|on-accent|danger|on-danger|shadow)[\w-]*|color-scheme|filter):/, `${file}: ${rule}`);
      }
    }
  }
  assert.ok(selectors >= 2);
});

test('site pages do not branch on platform or maintain a second layout flag', () => {
  for (const file of globSync('source/interface/**/*.{ts,tsx,css}')) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /data-mobile|dataset\.mobile\b/, file);
    if (/\/(screens|features)\//.test(file)) {
      assert.doesNotMatch(source, /data-platform|dataset\.platform|usePlatform\(|['"](?:mobile|desktop)['"]/, file);
    }
  }
});
