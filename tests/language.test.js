import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path/posix';
import { test } from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';

// Exclude local installations and generated data, not checked-in dependencies.
const local = new Set(['.git', 'dist', 'runtime', 'agent', 'data', 'temp', 'PiSource', 'config.json']);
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
    const raw = readFileSync(path, 'utf8');
    // Palette attribution and color names are comments, not UI strings.
    const source = path.endsWith('.css') ? raw.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, ' ')) : raw;
    if (!chinese.test(source)) continue;
    source.split('\n').forEach((line, i) => {
      if (chinese.test(line)) errors.push(`${path}:${i + 1}`);
    });
  }
  assert.deepEqual(errors, []);
});

test('authorization codes and full callback URLs are not interchangeable', async () => {
  const { loginField } = await import('../source/interface/features/login-copy.ts');
  const text = i18n.login;
  assert.equal(loginField({ label: 'Paste the code Anthropic shows after you sign in:', hint: 'code#state' }).hint, text.pasteCode);
  assert.equal(loginField({ label: 'Paste the final redirect URL here:', hint: 'http://localhost' }).hint, text.pasteUrl);
  assert.notEqual(text.pasteCode, text.pasteUrl);
});
