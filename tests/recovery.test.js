import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAssets } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

const failed = { status: 500, json: { code: 'INTERNAL' } };
const catalog = { providers: [
  { id: 'anthropic', name: 'Anthropic', supports: ['oauth'], models: [] },
  { id: 'amazon-bedrock', name: 'Amazon Bedrock', supports: ['apikey'], models: [] },
], defaultModel: null, readOnly: false };
const chats = { workspace: '/workspace', name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
const data = {
  me: { authenticated: true, expiresInMs: 600000, csrfToken: 'test' },
  settings: { profile: { displayName: 'User' }, appearance: { theme: 'light', greeting: true, tools: 'collapsed' } },
  models: catalog, chats, search: [], prompt: { enabled: true, body: 'original' },
};

test('async entry, page recovery and startup (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
  const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
    highlight: new URL('highlight.min.js', vendor) });
  const server = createServer((req, res) => serve(req.url, res, req.headers['sec-fetch-dest'] === 'document'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/interface/`;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const handlers = new Map();
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice(5);
    const result = handlers.has(path) ? await handlers.get(path)(route.request()) : { json: data[path] ?? {} };
    await route.fulfill(result);
  });
  function hold(key) {
    const pending = Promise.withResolvers();
    let hits = 0;
    handlers.set(key, () => { hits++; return pending.promise; });
    return { release: pending.resolve, count: () => hits };
  }
  const open = async title => {
    await page.getByTitle(i18n.chat.expandSidebar, { exact: true }).click();
    await page.getByTitle(i18n.chat.systemSettings, { exact: true }).click();
    await page.locator('.ui-settings-nav').getByText(title, { exact: true }).click();
  };
  const visible = selector => page.locator(selector).first().waitFor({ state: 'visible' });
  const no = async selector => assert.equal(await page.locator(selector).count(), 0, selector);
  const click = selector => page.locator(selector).first().click();

  const me = hold('me');
  await page.goto(base);
  await visible('#app .ui-placeholder.home');
  await no('.sense-side-user, .ui-message-input');
  me.release(failed);
  await visible('.ui-exception');
  assert.equal(await page.locator('.ui-exception button').count(), 1);
  handlers.clear();
  const list = hold('chats');
  await click('.ui-exception button');
  await visible('.sense-chat-pane .ui-placeholder.home');
  await no('.sense-greeting:visible');
  await click('.ui-topbar-chat .ui-topbar-end button');
  const query = page.locator('.ui-search-modal input');
  await query.fill('Plan');
  await visible('.ui-placeholder.search');
  await no('.ui-search-results .ui-empty');
  list.release({ json: chats });
  await visible('.ui-search-results [role=option]');
  assert.equal(await query.inputValue(), 'Plan');
  await query.fill(i18n.prompts.system);
  const late = hold('prompt');
  await click('.ui-search-results [role=option]');
  await visible('.ui-search-results .ui-spinner');
  await page.keyboard.press('Escape');
  late.release({ json: data.prompt });
  await visible('.sense-greeting');
  await open(i18n.settings.models);
  await no('.ui-modal-subpage');
  const edit = page.locator('[data-setting-key=systemPrompt] button');
  const read = hold('prompt');
  await edit.evaluate(btn => { btn.click(); btn.click(); });
  await visible('[data-setting-key=systemPrompt] .ui-spinner');
  assert.equal(read.count(), 1);
  await no('.ui-modal-subpage');
  read.release(failed);
  await visible('[data-setting-key=systemPrompt] .ui-retry');
  await edit.click();
  await visible('[data-setting-key=systemPrompt] .ui-retry');
  assert.equal(read.count(), 2);
  await no('.ui-toast, .ui-modal-subpage');
  handlers.delete('prompt');
  await edit.click();
  const input = page.locator('.ui-modal-subpage textarea');
  await input.fill('draft');
  handlers.set('prompt', () => failed);
  await click('.ui-form-actions .primary');
  await visible('.ui-form-actions .ui-retry');
  assert.equal(await input.inputValue(), 'draft');
  await no('.ui-toast');
  handlers.delete('prompt');
  await click('.ui-form-actions .ui-retry');
  await input.waitFor({ state: 'detached' });

  const directory = page.locator('.ui-settings-content input[type=search]');
  await directory.fill('Amazon');
  const connect = hold('provider-login');
  await click('[data-focus-key="provider:amazon-bedrock"]');
  await visible('.ui-provider-link .ui-spinner');
  await no('.ui-modal-subpage');
  connect.release(failed);
  await visible('.ui-provider-link.ui-retry');
  assert.ok(await page.getByText(i18n.recovery.connect, { exact: true }).isVisible());
  const update = hold('models');
  handlers.set('provider-login', () => ({ body: '{"type":"end"}\n' }));
  await click('.ui-provider-link.ui-retry');
  await visible('.ui-placeholder.models');
  update.release(failed);
  await visible('.ui-provider-link.ui-retry');
  assert.equal(await directory.inputValue(), 'Amazon');
  assert.ok(await page.getByText(i18n.recovery.models, { exact: true }).last().isVisible());
  handlers.delete('models');
  await click('.ui-provider-link.ui-retry');
  await visible('.ui-provider-link:not(.ui-retry)');
  assert.equal(update.count(), 1);
  await directory.fill('');
  await click('[data-focus-key="provider:anthropic"]');
  const oauth = hold('provider-login');
  await click('.ui-login-stage button');
  await visible('.ui-login-stage .ui-spinner');
  oauth.release(failed);
  await visible('.ui-login-stage .ui-retry');
  assert.equal(await page.locator('.ui-modal-subpage').count(), 1);

  handlers.clear();
  const ws = hold('chats');
  await page.reload();
  await open(i18n.settings.workspace);
  await visible('.ui-placeholder.workspace');
  await no('[data-setting-key=chats]');
  ws.release({ json: chats });
  await visible('[data-setting-key=chats]');
  assert.match(await page.locator('[data-setting-key=chats]').innerText(), /1/);
  handlers.set('chats', () => failed);
  await page.reload();
  await page.getByTitle(i18n.chat.expandSidebar, { exact: true }).click();
  await visible('.sense-side .ui-exception');
  handlers.delete('chats');
  await click('.sense-side .ui-exception button');
  await visible('.ui-session-row');
  await click('.ui-session-row .ui-icon-btn');
  const session = hold('prompt');
  await page.getByText(i18n.chat.settings, { exact: true }).click();
  await visible('[role=menuitem] .ui-spinner');
  session.release(failed);
  await visible('[role=menuitem].ui-retry');
  handlers.delete('prompt');
  await click('[role=menuitem].ui-retry');
  await visible('[role=dialog] textarea');

  const models = hold('models');
  await page.reload();
  await open(i18n.settings.models);
  await visible('.ui-placeholder.models');
  models.release(failed);
  await visible('.ui-settings .ui-exception');
  assert.equal(await page.locator('.ui-settings .ui-exception button').count(), 2);
  await click('.ui-settings .ui-exception .secondary');
  await visible('.ui-model-btn.ui-retry');
  await page.locator('.ui-message-input').fill('draft');
  const reload = hold('models');
  await click('.ui-model-btn');
  await visible('.ui-model-btn .ui-spinner');
  await no('.ui-modal');
  reload.release({ json: catalog });
  await visible('.ui-model-btn:not(.ui-retry):not(.ui-wait)');
  assert.equal(await page.locator('.ui-message-input').inputValue(), 'draft');

  handlers.set('me', () => ({ json: { authenticated: false, csrfToken: 'guest' } }));
  await page.goto(base + 'login#expired');
  await visible('.ui-exception');
  await click('.ui-exception button');
  await visible('input[type=password]');
  const missing = await page.goto(base + 'removed');
  assert.equal(missing.status(), 404);
  await visible('.ui-exception');
  assert.equal(await page.locator('.ui-exception button').innerText(), i18n.recovery.back);
  assert.deepEqual(errors, []);
});

test('interrupted sign-in stays in form and feedback stays in active window (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
  const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
    highlight: new URL('highlight.min.js', vendor) });
  const server = createServer((req, res) => serve(req.url, res, req.headers['sec-fetch-dest'] === 'document'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/interface/`;
  const models = { providers: [
    { id: 'amazon-bedrock', name: 'Amazon Bedrock', supports: ['apikey'], connected: false, models: [] },
    { id: 'anthropic', name: 'Anthropic', supports: ['oauth'], connected: false, models: [] },
  ], defaultModel: null, readOnly: false };
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let calls = 0, oauthCalls = 0, chats;
  const streamed = async route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    if (key === 'provider-login') {
      const request = route.request();
      const stream = JSON.parse(request.postData() || '{}');
      const oauthCall = stream.provider === 'anthropic';
      if (oauthCall) oauthCalls++;
      else calls++;
      const retried = (oauthCall ? oauthCalls : calls) > 1;
      const prompt = oauthCall
        ? { type: 'prompt', id: 'code', label: 'Paste the code Anthropic shows', secret: false }
        : { type: 'prompt', id: 'profile', label: 'Enter AWS profile name', secret: false };
      return route.fulfill({ body: JSON.stringify(prompt) + '\n' + (retried ? '{"type":"end"}\n' : '') });
    }
    const json = key === 'models' ? models : key === 'chats' ? chats : data[key] ?? {};
    await route.fulfill({ json });
  };
  await page.route('**/api/**', streamed);
  const visible = selector => page.locator(selector).first().waitFor({ state: 'visible' });
  const click = selector => page.locator(selector).first().click();
  const openModels = async () => {
    await page.getByTitle(i18n.chat.expandSidebar, { exact: true }).click();
    await page.getByTitle(i18n.chat.systemSettings, { exact: true }).click();
    await page.locator('.ui-settings-nav').getByText(i18n.settings.models, { exact: true }).click();
  };

  chats = { workspace: '/workspace', name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
  await page.goto(base);
  await visible('.ui-topbar-chat:visible');
  await openModels();
  await click('[data-focus-key="provider:amazon-bedrock"]');
  await visible('.ui-modal-subpage input');
  await visible('.ui-modal-subpage .ui-retry');
  assert.equal(await page.locator('.ui-modal-subpage .ui-retry').innerText(), i18n.login.reconnect);
  assert.ok(await page.getByText(i18n.login.interrupted, { exact: true }).isVisible());
  assert.equal(await page.locator('.ui-modal-subpage input').isDisabled(), false);
  await page.locator('.ui-modal-subpage input').fill('work');
  await page.evaluate(() => {
    const seen = window.__seen = [];
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        const input = node instanceof HTMLElement ? node.querySelector('input') : null;
        if (input) seen.push({ value: input.value, disabled: input.disabled });
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await click('.ui-modal-subpage .ui-retry');
  await page.waitForFunction(() => window.__seen.some(item => item.value === 'work' && !item.disabled));
  await page.locator('.ui-modal-subpage').waitFor({ state: 'detached' });
  assert.equal(calls, 2);
  assert.equal(await page.locator('.ui-modal-subpage .ui-field-error').count(), 0);

  await click('[data-focus-key="provider:anthropic"]');
  await visible('.ui-login-stage button');
  const top = '.ui-modal-subpage:not([hidden])';
  await click('.ui-login-stage button');
  await visible(top + ' input');
  await visible(top + ' .ui-retry');
  assert.equal(await page.locator(top + ' .ui-retry').innerText(), i18n.recovery.authorize);
  assert.ok(await page.getByText(i18n.login.interruptedAuth, { exact: true }).isVisible());
  assert.equal(await page.locator(top + ' input').inputValue(), '');
  assert.equal(await page.locator(top + ' input').isDisabled(), true);
  await page.evaluate(() => { window.__seen.length = 0; });
  await click(top + ' .ui-retry');
  await page.waitForFunction(() => window.__seen?.some(item => item.value === '' && !item.disabled));
  await page.locator('.ui-modal-subpage').waitFor({ state: 'detached' });
  assert.equal(oauthCalls, 2);
  assert.equal(await page.locator('.ui-modal-subpage .ui-field-error').count(), 0);
  assert.deepEqual(errors, []);

  const desktop = await browser.newPage({ viewport: { width: 1280, height: 844 }, colorScheme: 'light' });
  desktop.on('pageerror', error => errors.push(error.message));
  const pending = Promise.withResolvers();
  await desktop.route('**/api/**', async route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    if (key === 'chats') {
      await pending.promise;
      return route.fulfill(failed);
    }
    const json = key === 'models' ? models : data[key] ?? {};
    await route.fulfill({ json });
  });
  await desktop.goto(base);
  await desktop.locator('.sense-side .ui-placeholder.sidebar').waitFor({ state: 'visible' });
  await desktop.getByTitle(i18n.chat.systemSettings, { exact: true }).click();
  await desktop.locator('.ui-settings-nav').getByText(i18n.settings.workspace, { exact: true }).click();
  await desktop.locator('.ui-settings-content .ui-placeholder.workspace').waitFor({ state: 'visible' });
  pending.resolve();
  await desktop.locator('.ui-settings-content .ui-exception').waitFor({ state: 'visible' });
  assert.equal(await desktop.locator('.sense-side .ui-exception').isVisible(), false);
  await desktop.locator('.ui-modal-head .ui-topbar-end button').click();
  await desktop.locator('.sense-side .ui-exception').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
});
