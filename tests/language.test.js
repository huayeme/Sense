import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path/posix';
import { test } from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';
import * as gallery from '../source/interface/i18n/gallery.zh-CN.ts';

// Exclude local installations and generated data, not checked-in dependencies.
const local = new Set(['.git', 'runtime', 'agent', 'data', 'temp', 'PiSource', 'config.json']);
function* projectFiles(dir = '.') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (local.has(path) || entry.name === 'node_modules') continue;
    if (entry.isDirectory()) yield* projectFiles(path);
    else if (entry.isFile() && !/\.(md|mdx|rst|woff2?|png|jpg|gif|webp|ico)$/i.test(path)) yield path;
  }
}

test('Chinese text and punctuation are confined to interface localization', () => {
  const errors = [];
  const chinese = /[\p{Script=Han}\u3001\u3002\u3008-\u3011\uff01-\uff5e]/u;
  for (const path of projectFiles()) {
    if (path.startsWith('source/interface/i18n/')) continue;
    const source = readFileSync(path, 'utf8');
    if (!chinese.test(source)) continue;
    source.split('\n').forEach((line, i) => {
      if (chinese.test(line)) errors.push(`${path}:${i + 1}`);
    });
  }
  assert.deepEqual(errors, []);
});

test('standalone interface references existing localized messages', () => {
  const messages = { i18n, ...gallery };
  for (const page of ['gallery.html', 'guide.js', 'providers.js', 'connection.js', 'components.js', 'home.js']) {
    const source = readFileSync(`preview/${page}`, 'utf8');
    for (const [ref] of source.matchAll(/\b(?:i18n\.\w+|galleryText|guideText|authText|catalogText)\.\w+/g)) {
      const message = ref.split('.').reduce((value, key) => value?.[key], messages);
      assert.notEqual(message, undefined, `${page}: ${ref}`);
    }
  }
});
