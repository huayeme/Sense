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

async function lightSite(t) {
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
  return { browser, base };
}

test('async entry, page recovery and startup (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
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
    await page.locator('.ui-settings nav').getByText(title, { exact: true }).click();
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
  await query.fill(i18n.prompts.project);
  const late = hold('prompt');
  await click('.ui-search-results [role=option]');
  await visible('.ui-search-results .ui-spinner');
  await page.keyboard.press('Escape');
  late.release({ json: data.prompt });
  await visible('.sense-greeting');
  await open(i18n.settings.workspace);
  await no('.ui-modal-subpage');
  const edit = page.locator('[data-setting-key=prompt]');
  const read = hold('prompt');
  await edit.dblclick();
  await visible('[data-setting-key=prompt] [role=status]');
  assert.equal(read.count(), 1);
  await no('.ui-modal-subpage');
  read.release(failed);
  await visible('[data-setting-key=prompt] [role=alert]');
  await edit.click();
  await visible('[data-setting-key=prompt] [role=alert]');
  assert.equal(read.count(), 2);
  await no('.ui-toast, .ui-modal-subpage');
  handlers.delete('prompt');
  await edit.click();
  const input = page.locator('.ui-modal-subpage textarea');
  await input.fill('draft');
  handlers.set('prompt', () => failed);
  await input.blur();
  await visible('.ui-editor-section [role=alert]');
  assert.equal(await input.inputValue(), 'draft');
  await no('.ui-toast, .ui-form-actions');
  handlers.delete('prompt');
  await page.getByRole('button', { name: i18n.chat.retry, exact: true }).click();
  await page.keyboard.press('Escape');
  await input.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await page.locator('.ui-settings nav').getByText(i18n.settings.models, { exact: true }).click();
  const directory = page.locator('.ui-settings-content input[type=search]');
  await directory.fill('Amazon');
  const connect = hold('provider-login');
  const action = name => page.locator('.ui-settings').getByRole('button', { name, exact: true });
  await page.getByText('Amazon Bedrock', { exact: true }).click();
  await action(i18n.settings.awsCredentials).click();
  await visible('.ui-modal-subpage:visible [role=status]');
  connect.release(failed);
  await action(i18n.login.reconnect).waitFor();
  const update = hold('models');
  handlers.set('provider-login', () => ({ body: '{"type":"end"}\n' }));
  await action(i18n.login.reconnect).click();
  await visible('.ui-modal-subpage:visible [role=status]');
  update.release(failed);
  await action(i18n.recovery.models).waitFor();
  assert.equal(await directory.inputValue(), 'Amazon');
  handlers.delete('models');
  await action(i18n.recovery.models).click();
  await action(i18n.recovery.models).waitFor({ state: 'detached' });
  assert.equal(update.count(), 1);
  await page.keyboard.press('Escape');
  await directory.fill('');
  await page.getByText('Anthropic', { exact: true }).click();
  const oauth = hold('provider-login');
  await action(i18n.login.claude).click();
  await visible('.ui-modal-subpage:visible [role=status]');
  oauth.release(failed);
  await action(i18n.recovery.authorize).waitFor();
  assert.equal(await page.locator('.ui-modal-subpage:visible').count(), 1);

  handlers.clear();
  const ws = hold('chats');
  await page.reload();
  await open(i18n.settings.workspace);
  await visible('.ui-settings-content [role=status]');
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
  await visible('.ui-settings-content [role=status]');
  models.release(failed);
  await action(i18n.recovery.models).waitFor();
  await action(i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  await page.keyboard.press('Escape');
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
  const { browser, base } = await lightSite(t);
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
    await page.locator('.ui-settings nav').getByText(i18n.settings.models, { exact: true }).click();
  };

  chats = { workspace: '/workspace', name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
  await page.goto(base);
  await visible('.ui-topbar-chat:visible');
  await openModels();
  const action = name => page.locator('.ui-settings').getByRole('button', { name, exact: true });
  await page.getByText('Amazon Bedrock', { exact: true }).click();
  await action(i18n.settings.awsCredentials).click();
  const field = page.locator('.ui-modal-subpage:visible input');
  await action(i18n.login.reconnect).waitFor();
  assert.ok(await page.getByText(i18n.login.interrupted, { exact: true }).isVisible());
  assert.equal(await field.isDisabled(), false);
  await field.fill('work');
  await action(i18n.login.reconnect).click();
  await action(i18n.settings.awsCredentials).waitFor();
  assert.equal(calls, 2);
  assert.equal(await page.locator('.ui-modal-subpage [role=alert]').count(), 0);
  await page.keyboard.press('Escape');
  await page.getByText('Anthropic', { exact: true }).click();
  await action(i18n.login.claude).click();
  await action(i18n.recovery.authorize).waitFor();
  assert.ok(await page.getByText(i18n.login.interruptedAuth, { exact: true }).isVisible());
  assert.equal(await field.inputValue(), '');
  assert.equal(await field.isDisabled(), true);
  await action(i18n.recovery.authorize).click();
  await action(i18n.login.claude).waitFor();
  assert.equal(oauthCalls, 2);
  assert.equal(await page.locator('.ui-modal-subpage [role=alert]').count(), 0);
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
  await desktop.locator('.ui-settings nav').getByText(i18n.settings.workspace, { exact: true }).click();
  await desktop.locator('.ui-settings-content .ui-placeholder.workspace').waitFor({ state: 'visible' });
  pending.resolve();
  await desktop.locator('.ui-settings-content .ui-exception').waitFor({ state: 'visible' });
  assert.equal(await desktop.locator('.sense-side .ui-exception').isVisible(), false);
  await desktop.locator('.ui-modal-head .ui-topbar-end button').click();
  await desktop.locator('.sense-side .ui-exception').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
});

test('independent drafts, search sources and toolbar geometry (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
  const errors = [];
  const model = { provider: 'sample', id: 'chat' };
  const models = { readOnly: false, defaultModel: model, providers: [{
    id: model.provider, name: 'Sample', connected: true, supports: ['apikey'],
    models: [{ id: model.id, name: 'Chat', enabled: true, levels: [] }],
  }] };
  for (const width of [320, 1280]) {
    const mobile = width === 320;
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: 'light', hasTouch: mobile });
    page.on('pageerror', e => errors.push(e.message));
    const pending = new Map();
    function hold(key) {
      const wait = Promise.withResolvers();
      const received = Promise.withResolvers();
      pending.set(key, request => { received.resolve(request); return wait.promise; });
      return { request: received.promise, release: wait.resolve };
    }
    await page.route('**/api/**', async route => {
      const key = new URL(route.request().url()).pathname.slice(5);
      const handle = pending.get(key);
      pending.delete(key);
      await route.fulfill(handle ? await handle(route.request()) : { json: data[key] ?? {} });
    });
    const side = async () => {
      if (mobile) await page.getByTitle(i18n.chat.expandSidebar, { exact: true }).click();
    };
    const initial = hold('models');
    await page.goto(base);
    await side();
    await page.getByTitle(i18n.chat.systemSettings, { exact: true }).click();
    await page.locator('.ui-settings nav').getByText(i18n.settings.models, { exact: true }).click();
    if (mobile) {
      await page.locator('.ui-settings-content [role=status]').waitFor();
      initial.release({ json: models });
      const search = page.getByPlaceholder(i18n.providers.searchCatalog);
      await search.waitFor();
      for (const width of [320, 349, 350, 390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await search.evaluate(node => node.getBoundingClientRect().width), width - 32);
        assert.equal(await page.getByRole('button', { name: i18n.custom.addProvider }).count(), 0);
      }
    } else {
      const toolbar = page.locator('.ui-settings-content .ui-search-toolbar');
      const widths = [861, 1280];
      const measure = async () => {
        const positions = [];
        for (const w of widths) {
          await page.setViewportSize({ width: w, height: 844 });
          positions.push(await toolbar.evaluate(bar => [...bar.children, bar.nextElementSibling.querySelector('.ui-provider-link'),
            ...bar.closest('.ui-settings-content').querySelectorAll('.ui-section .ui-row')].map(el => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return [x, y, width, height];
          })));
        }
        return positions;
      };
      await page.locator('.ui-placeholder.models').waitFor();
      assert.ok(await toolbar.evaluate(el => el.inert));
      const before = await measure();
      assert.equal(before[0].length, 10);
      initial.release({ json: models });
      await page.locator('[data-focus-key=provider-add]').waitFor();
      assert.deepEqual(await measure(), before);
    }
    await page.setViewportSize({ width, height: 844 });
    await page.keyboard.press('Escape');
    if (mobile) {
      await page.keyboard.press('Escape');
      await page.getByText(i18n.chat.create, { exact: true }).click();
    }

    const search = page.locator('.ui-search-modal input');
    const results = page.locator('.ui-search-results');
    const history = hold('search');
    await page.keyboard.press('Control+k');
    const themeLabel = mobile ? i18n.mobile.theme : i18n.settings.theme;
    await search.fill(themeLabel);
    const setting = results.getByText(themeLabel, { exact: true });
    await history.request;
    await setting.waitFor();
    await results.locator('.ui-placeholder.search').waitFor();
    await search.press('ArrowDown');
    history.release(failed);
    await results.getByText(i18n.search.historyFailed).waitFor();
    assert.ok(await setting.isVisible());
    assert.equal(await results.locator('.ui-empty,.ui-exception').count(), 0);
    const retry = hold('search');
    await results.getByText(i18n.chat.retry, { exact: true }).click();
    assert.equal((await retry.request).postDataJSON().query, themeLabel);
    retry.release({ headers: { 'X-Search-Partial': '1' }, json: [{ id: 'late', role: 'title', title: themeLabel + ' result', text: '', updatedAt: 0 }] });
    await results.locator('.ui-placeholder.search').waitFor({ state: 'detached' });
    await results.getByText(i18n.search.historyPartial).waitFor();
    assert.equal(await results.locator('[role=option]').count(), 3);
    const complete = hold('search');
    await results.getByText(i18n.chat.retry, { exact: true }).click();
    await complete.request;
    assert.equal(await results.locator('[role=option]').count(), 2);
    complete.release({ json: [] });
    await results.locator('.ui-placeholder.search').waitFor({ state: 'detached' });
    assert.equal(await results.locator('[role=option]').count(), 1);
    assert.equal(await results.locator('[aria-selected=true] .ui-search-item-title').textContent(), themeLabel);
    await search.press('Enter');
    await page.locator('[data-setting-key=theme]').waitFor();
    await page.keyboard.press('Escape');
    if (mobile) await page.keyboard.press('Escape');

    const draft = page.locator('.ui-message-input');
    const send = page.locator('.ui-send-button');
    const fresh = async () => { await side(); await page.getByText(i18n.chat.create, { exact: true }).click(); };
    await draft.fill('first');
    await fresh();
    assert.equal(await draft.inputValue(), 'first');
    await draft.evaluate(input => {
      const files = new DataTransfer();
      files.items.add(new File(['abc'], 'note.txt'));
      input.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: files }));
    });
    const upload = hold('upload');
    const first = hold('send');
    await send.click();
    await upload.request;
    await fresh();
    assert.equal(await draft.inputValue(), '');
    await draft.fill('second');
    upload.release({ json: { chat: 'first', token: 'file' } });
    assert.deepEqual((await first.request).postDataJSON().attachments, ['file']);
    const second = hold('send');
    await send.click();
    await second.request;
    await fresh();
    await draft.fill('third');
    first.release(failed);
    second.release(failed);
    await side();
    const rows = page.locator('.ui-session-row');
    await rows.getByText(i18n.chat.unsent).nth(1).waitFor();
    await rows.getByText('first', { exact: true }).click();
    assert.equal(await draft.inputValue(), 'first');
    assert.equal(await page.locator('.ui-composer .ui-attachment-name').textContent(), 'note.txt');
    const resend = hold('send');
    await send.click();
    const payload = (await resend.request).postDataJSON();
    assert.equal(payload.text, 'first');
    assert.deepEqual(payload.attachments, ['file']);
    await side();
    await rows.getByText('second', { exact: true }).click();
    assert.equal(await draft.inputValue(), 'second');
    assert.equal(await page.locator('.ui-composer .ui-attachment-name').count(), 0);
    await fresh();
    resend.release({ body: [
      { type: 'chat', id: 'first' },
      { type: 'end', status: 'done', model, thinking: 'auto', messages: [{ role: 'user', text: 'first' }], paging: { ids: ['q1'] } },
    ].map(event => JSON.stringify(event) + '\n').join('') });
    await rows.filter({ hasText: 'first' }).locator('.ui-spinner').waitFor({ state: 'detached' });
    assert.equal(await draft.inputValue(), 'third');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sense:chat:/workspace')), null);
    await page.close();
  }
  assert.deepEqual(errors, []);
});

test('editing survives navigation; catalog writes, navigation and availability are independent (light)', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const errors = [];
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: 'light' });
    page.on('pageerror', error => errors.push(error.message));
    const provider = { id: 'sample', name: 'Sample', connected: true, supports: ['apikey'],
      models: ['Alpha', 'Beta', 'Gamma', 'Delta'].map(id => ({ id, name: id, enabled: true, levels: [] })) };
    const other = catalog.providers[1];
    const snapshot = (id, connected = false) => ({ readOnly: false, providers: [provider, { ...other, connected }],
      defaultModel: { provider: provider.id, id } });
    const writes = [];
    const first = Promise.withResolvers();
    let models = () => ({ json: snapshot('Alpha') });
    await page.route('**/api/**', async route => {
      const req = route.request();
      const key = new URL(req.url()).pathname.slice(5);
      if (key === 'models') return route.fulfill(await models());
      if (key === 'default-model') {
        const { id } = req.postDataJSON();
        writes.push(id);
        if (id === 'Beta') await first.promise;
        if (id === 'Alpha') return route.fulfill(failed);
        return route.fulfill({ json: snapshot(id) });
      }
      if (key === 'provider-login') return route.fulfill({ body: '{"type":"end"}\n' });
      if (key === 'branch') return route.fulfill(failed);
      if (key === 'chat') return route.fulfill({ json: { messages: [{ role: 'user', text: 'question' }], paging: { ids: ['q'] } } });
      await route.fulfill({ json: data[key] ?? {} });
    });
    const side = async () => {
      const expand = page.getByTitle(i18n.chat.expandSidebar, { exact: true });
      if (width < 860 && await expand.getAttribute('aria-expanded') !== 'true') await expand.click();
    };
    const open = async () => {
      await side();
      await page.getByTitle(i18n.chat.systemSettings, { exact: true }).click();
      await page.locator('.ui-settings nav').getByText(i18n.settings.models, { exact: true }).click();
    };
    const close = async () => {
      await page.keyboard.press('Escape');
      if (width < 860) await page.keyboard.press('Escape');
    };
    await page.goto(base);
    const select = async title => { await side(); await page.getByText(title, { exact: true }).first().click(); };
    await select('Plan');
    const edit = page.getByRole('button', { name: i18n.chat.editQuestion, exact: true });
    await edit.click();
    const draft = page.locator('.sense-edit-question textarea');
    await draft.fill('revised');
    await select(i18n.chat.create);
    await select('Plan');
    assert.equal(await draft.inputValue(), 'revised');
    await page.locator('.sense-edit-question .primary').click();
    await page.locator('.sense-edit-question textarea:not([readonly])').waitFor();
    assert.equal(await draft.inputValue(), 'revised');
    await draft.press('Escape');
    await edit.click();
    assert.equal(await draft.inputValue(), 'question');
    await draft.press('Escape');
    await select(i18n.chat.create);
    await page.locator('.ui-message-input').fill('ready');
    await open();
    if (width === 390) {
      const query = page.getByPlaceholder(i18n.providers.searchCatalog);
      await query.fill('Sample');
      await page.getByText('Sample', { exact: true }).click();
      await page.getByRole('button', { name: i18n.custom.list, exact: true }).click();
      const cards = page.getByRole('article');
      await cards.first().waitFor();
      assert.equal(await cards.count(), 4);
      await page.getByPlaceholder(i18n.chat.searchModels).fill('Beta');
      assert.equal(await cards.count(), 1);
      await page.keyboard.press('Escape');
      if (await cards.first().isVisible()) await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      assert.equal(await query.inputValue(), 'Sample');
      await close();
      assert.equal(await page.locator('.ui-send-button').isEnabled(), true);
      await page.close();
      continue;
    }
    const model = page.locator('[data-setting-key=defaultModel] button');
    for (const name of ['Beta', 'Gamma', 'Delta']) {
      await model.click();
      await page.getByText(name, { exact: true }).last().click();
    }
    assert.deepEqual(writes, ['Beta']);
    const saved = page.waitForResponse(r => r.url().endsWith('/default-model') && r.request().postDataJSON().id === 'Delta');
    first.resolve();
    await saved;
    await page.locator('.ui-model-btn').filter({ hasText: 'Delta' }).waitFor({ state: 'attached' });
    assert.equal(await model.innerText(), 'Delta');
    assert.deepEqual(writes, ['Beta', 'Delta']);
    await model.click();
    await page.getByText('Alpha', { exact: true }).last().click();
    await page.getByText(i18n.custom.defaultFailed, { exact: true }).first().waitFor();
    assert.equal(await model.innerText(), 'Delta');
    const login = page.locator('[data-focus-key="provider:amazon-bedrock"]');
    models = () => failed;
    await login.click();
    await page.locator('.ui-provider-link.ui-retry').waitFor();
    await close();
    assert.equal(await page.locator('.ui-send-button').isEnabled(), true);
    assert.equal(await page.locator('.ui-model-btn').innerText(), 'Delta');
    await open();
    models = () => ({ json: snapshot('Delta') });
    await login.click();
    await page.locator('.ui-provider-link.ui-retry').waitFor({ state: 'detached' });
    const slow = Promise.withResolvers();
    models = () => slow.promise;
    await login.click();
    await page.locator('.ui-placeholder.models').waitFor();
    await close();
    await open();
    const query = page.locator('.ui-settings-content input[type=search]');
    await query.fill('a');
    slow.resolve({ json: snapshot('Delta', true) });
    await page.locator('.ui-directory-group').nth(1).waitFor({ state: 'detached' });
    await login.waitFor();
    assert.equal(await query.inputValue(), 'a');
    assert.ok(await query.evaluate(el => el === document.activeElement));
    assert.equal(await page.locator('.ui-modal-subpage').count(), 0);
    await page.close();
  }
  assert.deepEqual(errors, []);
});

test('stale list, independent composer drafts and interrupted sends (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, colorScheme: 'light' });
  const errors = [], sent = [], receipts = [];
  page.on('pageerror', error => errors.push(error.message));
  const model = { provider: 'sample', id: 'chat' };
  const models = { readOnly: false, defaultModel: model, providers: [{
    id: model.provider, name: 'Sample', connected: true, supports: ['apikey'],
    models: [{ id: model.id, name: 'Chat', enabled: true, levels: [] }],
  }] };
  const history = { model, thinking: 'auto', busy: false, paging: { ids: ['q1'] },
    messages: [{ role: 'user', text: 'first' }, { role: 'assistant', text: 'reply' }] };
  const retry = Promise.withResolvers(), failing = Promise.withResolvers();
  let lists = 0;
  await page.route('**/api/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.slice(5);
    if (path === 'chats') {
      lists++;
      if (lists === 1) return route.fulfill(failed);
      if (lists === 2) { await retry.promise; return route.fulfill({ json: { ...chats, chats: [] } }); }
    }
    if (path === 'upload') return route.fulfill({ json: { chat: 'new', token: url.searchParams.get('name') } });
    if (path === 'send') {
      if (req.method() === 'GET') {
        receipts.push(url.searchParams.get('key'));
        return route.fulfill({ json: receipts.length === 1 ? { id: 'new', status: 'done' } : { status: 'unknown' } });
      }
      sent.push(req.postDataJSON());
      if (sent.length === 2) { await failing.promise; return route.fulfill(failed); }
      const events = [{ type: 'chat', id: 'new' }];
      if (sent.length === 1) events.push({ type: 'end', status: 'done', ...history });
      return route.fulfill({ body: events.map(event => JSON.stringify(event) + '\n').join('') });
    }
    await route.fulfill({ json: path === 'models' ? models : path === 'chat' ? history : data[path] ?? {} });
  });
  await page.goto(base);
  const draft = page.locator('.ui-message-input'), send = page.locator('.ui-send-button');
  const saved = page.locator('.sense-saved-draft');
  const add = name => draft.evaluate((input, name) => {
    const files = new DataTransfer();
    files.items.add(new File(['abc'], name));
    input.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: files }));
  }, name);
  const retryButton = page.locator('.sense-side .ui-exception .primary');
  await retryButton.waitFor();
  await Promise.all([page.waitForRequest('**/api/chats'), retryButton.click()]);
  await draft.fill('first');
  await send.click();
  await page.locator('.sense-msg-ai .markdown').waitFor();
  retry.resolve();
  await page.locator('.sense-side').getByText('Plan', { exact: true }).waitFor();
  assert.equal(lists, 3);
  await page.getByTitle(i18n.chat.quoteQuestion, { exact: true }).first().click();
  await draft.fill('contract');
  await add('a.txt');
  const posted = page.waitForRequest('**/api/send');
  await send.click();
  await posted;
  await draft.fill('quote');
  await add('b.txt');
  failing.resolve();
  await saved.waitFor();
  assert.equal(await draft.inputValue(), 'quote');
  const file = page.locator('.ui-composer .ui-attachment-name');
  assert.equal(await file.textContent(), 'b.txt');
  await saved.getByRole('button').click();
  assert.equal(await draft.inputValue(), 'contract');
  assert.equal(await file.textContent(), 'a.txt');
  assert.equal(await page.locator('.ui-quote-draft .ui-alert-bar-text').textContent(), 'first');
  await saved.getByRole('button').click();
  const refreshed = page.waitForResponse('**/api/chat?*');
  await send.click();
  await refreshed;
  await page.locator('.ui-reply-cursor').waitFor({ state: 'detached' });
  assert.equal(sent[2].text, 'quote');
  assert.deepEqual(sent[2].attachments, ['b.txt']);
  assert.deepEqual(receipts, [sent[2].key]);
  assert.equal(await draft.inputValue(), '');
  await saved.getByRole('button').click();
  await send.click();
  await saved.getByText(i18n.chat.sendUnknown, { exact: false }).waitFor();
  assert.equal(sent[3].text, '> first\n\ncontract');
  assert.deepEqual(sent[3].attachments, ['a.txt']);
  assert.equal(await draft.inputValue(), '');
  assert.equal(sent.length, 4);
  assert.deepEqual(errors, []);
});

test('native chat controls retain Pi usage, templates and workspace resources', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
  const chat = {
    messages: [{ role: 'user', text: 'Question' }, { role: 'assistant', text: 'Reply' }],
    paging: { ids: ['turn'], before: null, after: null }, model: null,
    usage: { contextUsage: { tokens: 250, contextWindow: 1000, percent: 25 },
      tokens: { input: 100, output: 150, cacheRead: 0, cacheWrite: 0, total: 250 }, cost: 0.01 },
  };
  const skill = { name: 'test', path: '/skills/test/SKILL.md', description: 'Test skill', body: 'Instructions' };
  const templates = [{ name: 'review', description: 'Review code' }];
  const responses = { ...data, chat, skill, templates, 'templates/reload': templates,
    skills: { skills: [skill], catalog: [], diagnostics: [] }, extensions: { extensions: [], catalog: [], diagnostics: [] },
    mcp: { errors: [], servers: [], connections: [] },
  };
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(5000);
    const errors = [], changes = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const request = route.request();
      const key = new URL(request.url()).pathname.slice(5);
      if (request.method() === 'POST' && ['mcp', 'templates'].includes(key)) changes.push(request.postDataJSON());
      return route.fulfill({ json: responses[key] ?? {} });
    });
    const sidebar = async () => { if (width === 390) await page.getByTitle(i18n.chat.expandSidebar).click(); };
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto(base);
    await page.locator('.sense-greeting').waitFor();
    await sidebar();
    await page.locator('.ui-session-title').click();
    await page.locator('.sense-question').waitFor();
    assert.equal(await page.locator('.sense-msg-ai .markdown').innerText(), 'Reply');
    await page.getByTitle(i18n.usage.title).click();
    await page.locator('.sense-usage:visible').waitFor();
    assert.equal(await page.locator('.sense-usage dd').first().innerText(), '250 / 1,000');
    await page.keyboard.press('Escape');
    const input = page.locator('.ui-message-input');
    await input.fill('/');
    await button(i18n.templates.create).click();
    await page.getByLabel(i18n.templates.name, { exact: true }).fill('summary');
    await page.getByLabel(i18n.templates.body).fill('Summarize $1');
    await button(i18n.templates.saveReload).click();
    await page.locator('.sense-templates').getByText('/review').waitFor();
    assert.deepEqual(changes.shift(), { name: 'summary', markdown: 'Summarize $1' });
    await input.fill('/re');
    await page.locator('.sense-templates').getByText('/review').click();
    assert.equal(await input.inputValue(), '/review ');
    await sidebar();
    await page.getByTitle(i18n.chat.systemSettings).click();
    await page.locator('.ui-settings nav').getByText(i18n.settings.workspace, { exact: true }).click();
    await page.locator('[data-setting-key=resources]').click();
    await page.getByRole('radio', { name: i18n.skills.title }).click();
    await button(i18n.skills.details).click();
    await page.getByText(skill.body).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-setting-key=mcp]').click();
    await button(i18n.mcp.add).click();
    await page.getByLabel(i18n.mcp.name, { exact: true }).fill('sample');
    await page.getByRole('radio', { name: 'HTTP' }).click();
    await page.getByLabel(i18n.mcp.url).fill('https://example.org/mcp');
    await button(i18n.prompts.save).click();
    await page.getByText(i18n.mcp.saved).waitFor();
    assert.deepEqual(changes, [{ action: 'add', name: 'sample', value: { url: 'https://example.org/mcp' } }]);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('mobile settings: grouped home, inline changes, provider permissions and model editor', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [], writes = [];
  page.setDefaultTimeout(6500);
  page.on('pageerror', error => errors.push(error.message));
  const { mobile: m, settings: s, providers: p, custom: c, security, workspace: w } = i18n;
  const model = { id: 'sample-v1', name: 'Sample', manual: true, enabled: false, image: true, thinking: true,
    levels: ['off', 'low', 'high'], contextWindow: 128000, maxTokens: 8192, cost: { input: 0, output: 1 } };
  const provider = { id: 'anthropic', name: 'Anthropic', supports: ['oauth', 'apikey'], models: [model], connected: false };
  const models = { providers: [provider], defaultModel: null, readOnly: false };
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(5);
    if (path === 'provider-catalog') {
      const change = request.postDataJSON();
      writes.push(change);
      if (change.op === 'models') Object.assign(model, change.models[0]);
      if (change.op === 'removeModel') provider.models = [];
    }
    return route.fulfill({ json: path === 'models' || path === 'provider-catalog' ? models : data[path] ?? {} });
  });
  const modal = page.locator('.ui-settings');
  const button = name => modal.getByRole('button', { name, exact: true });
  const back = () => button(i18n.ui.back).click();
  const open = async () => {
    await page.goto(base);
    await page.getByTitle(i18n.chat.expandSidebar).click();
    await page.getByTitle(i18n.chat.systemSettings).click();
    await modal.locator('nav').waitFor();
  };
  await open();
  const home = modal.locator('nav');
  assert.deepEqual(await home.getByRole('button').allTextContents(), [m.user, s.appearance, m.general, s.models,
    m.voice, s.workspace, s.privacy, security.title, s.advanced, m.about]);
  const search = home.getByRole('searchbox');
  await search.fill(m.tools);
  await search.press('Enter');
  await modal.locator('[data-setting-key=toolDetails] :focus').waitFor();
  await back();
  assert.equal(await search.inputValue(), m.tools);
  await search.press('Escape');
  assert.equal(await search.inputValue(), '');
  await search.fill(s.appearance);
  await search.press('ArrowDown');
  assert.ok(await button(s.appearance).evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  await modal.getByRole('radio', { name: s.dark }).click();
  await page.locator('html[data-theme=dark] .ui-settings-content [data-sense-theme=dark]').waitFor();
  await modal.getByRole('radiogroup', { name: m.tools }).getByText(m.off).click();
  await back();
  assert.ok(await button(s.appearance).evaluate(node => node === document.activeElement));
  await home.getByRole('button', { name: i18n.ui.clear }).click();
  assert.ok(await search.evaluate(node => !!node.closest('[data-sense-theme=dark]')));
  await button(s.workspace).click();
  const name = modal.getByRole('textbox', { name: w.name });
  await name.fill('Mobile');
  await name.press('Enter');
  await back();
  await button(s.workspace).click();
  assert.equal(await name.inputValue(), 'Mobile');
  await back();
  await button(s.advanced).click();
  const amount = modal.getByRole('textbox', { name: s.retries });
  await amount.fill('11');
  await amount.blur();
  await button(i18n.advanced.reset).click();
  assert.equal(await amount.inputValue(), '3');
  assert.equal(await modal.locator('.ui-form-actions').count(), 0);
  await back();
  const fieldStyle = field => field.evaluate(node => {
    const { x, y, height, width } = node.getBoundingClientRect();
    const { borderRadius, fontSize, backgroundColor, paddingLeft } = getComputedStyle(node);
    return { x, y, width, height, borderRadius, fontSize, backgroundColor, paddingLeft };
  });
  const homeStyle = await fieldStyle(search);
  await button(s.models).click();
  assert.deepEqual(await fieldStyle(modal.getByPlaceholder(p.searchCatalog)), homeStyle);
  await modal.getByText('Anthropic', { exact: true }).click();
  await button(m.keyLogin).click();
  await modal.getByPlaceholder(p.apiKey, { exact: true }).fill('sample-key');
  assert.ok(await button(p.connect).isEnabled());
  await back();
  await button(c.list).click();
  assert.ok(await modal.getByRole('switch').isDisabled());
  assert.ok(await button(m.editModel).isDisabled());
  assert.ok(await button(m.deleteModel).isDisabled());
  await back(); await back();
  await modal.getByText(m.custom, { exact: true }).click();
  await button(p.addRow).click();
  await modal.getByLabel(p.headerName).waitFor();
  await button(p.addModel).click();
  assert.equal(await modal.getByLabel(i18n.models.id, { exact: true }).count(), 2);
  assert.deepEqual(writes, []);
  Object.assign(provider, { connected: true, authMode: 'apikey', connection: 'apikey', removable: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await open();
  await button(s.models).click();
  await modal.getByText(m.group(p.statusOnline, 1)).waitFor();
  await modal.getByText('Anthropic', { exact: true }).click();
  await button(m.changeKey).waitFor();
  await button(m.deleteKey).waitFor();
  await button(c.list).click();
  const query = modal.getByPlaceholder(i18n.chat.searchModels);
  await query.fill('sample');
  await button(m.editModel).click();
  await modal.getByLabel(m.modelName, { exact: true }).fill('Sample edited');
  await button(m.classify).click();
  await button(i18n.prompts.save).click();
  await modal.getByRole('article', { name: 'Sample edited' }).waitFor();
  assert.equal(await query.inputValue(), 'sample');
  assert.equal(writes[0].previousId, model.id);
  assert.ok(await modal.getByRole('article').evaluate(node => node.scrollWidth <= node.clientWidth));
  await button(m.deleteModel).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByText(i18n.chat.cancel, { exact: true }).click();
  assert.equal(writes.length, 1);
  await button(m.deleteModel).click();
  await confirm.getByRole('button', { name: m.deleteModel }).click();
  await modal.getByRole('article').waitFor({ state: 'detached' });
  assert.equal(writes[1].op, 'removeModel');
  await button(i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  assert.equal(await modal.count(), 0);
  assert.deepEqual(errors, []);
});
