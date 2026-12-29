import assert from 'node:assert/strict';
import { globSync, readdirSync, readFileSync } from 'node:fs';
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
  for (const page of ['gallery.html', ...globSync('**/*.js', { cwd: 'preview' })]) {
    const source = readFileSync(`preview/${page}`, 'utf8');
    for (const [ref] of source.matchAll(/\b(?:i18n\.\w+|galleryText|guideText|authText|catalogText|screenText)\.\w+/g)) {
      const message = ref.split('.').reduce((value, key) => value?.[key], messages);
      assert.notEqual(message, undefined, `${page}: ${ref}`);
    }
  }
});

test('login prompts distinguish codes, redirects, setup and provider notices', async () => {
  const { loginChoice, loginField, loginNotice } = await import('../source/interface/features/login-copy.ts');
  const text = i18n.login;
  for (const [id, expected] of Object.entries({ browser: text.browser, copy_code: text.codeLogin,
    device_code: text.device, 'device-code': text.device, 'bearer-token': text.token,
    'aws-profile': text.awsProfile, 'credential-chain': text.awsChain, adc: text.defaultCredentials,
    'service-account': text.serviceFile, 'api-key': text.googleKey })) {
    assert.equal(loginChoice('google-vertex', { id, label: 'SDK fallback' }).label, expected);
  }
  assert.equal(loginChoice('example', { id: 'future', label: 'Future' }).label, 'Future');
  assert.equal(loginField({ label: 'Paste the code Anthropic shows after you sign in:', hint: 'code#state' }).hint, text.pasteCode);
  assert.equal(loginField({ label: 'Paste the final redirect URL here:', hint: 'http://localhost' }).hint, text.pasteUrl);
  assert.equal(loginField({ label: 'Configure AWS credentials, then press Enter to continue' }).confirmOnly, true);
  assert.equal(loginNotice({ text: 'Requests on the Google AI Ultra plan follow ...' }).note, text.googleDisclosure);
  assert.equal(loginNotice({ url: 'https://example.org', text: 'Unpaid Services terms' }).link, text.googleTerms);
  assert.equal(loginNotice({ code: 'ABC' }).link, text.verify);
  assert.equal(loginNotice({ text: 'Exchanging authorization code for tokens...' }).status, text.verifying);
});
