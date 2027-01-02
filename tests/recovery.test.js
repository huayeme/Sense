import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAssets } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

const failed = { status: 500, json: { code: 'INTERNAL' } };
const catalog = { providers: [
  { id: 'anthropic', name: 'Anthropic', supports: ['oauth'], connected: false, models: [] },
  { id: 'amazon-bedrock', name: 'Amazon Bedrock', supports: ['apikey'], connected: false, models: [] },
], defaultModel: null, readOnly: false };
const chats = { workspace: '/workspace', projectTrusted: false, name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
const data = {
  advanced: { budgets: {}, suggested: { minimal: 1024, low: 2048, medium: 8192, high: 16384 }, transport: 'auto',
    cacheWarming: 'idle', retryEnabled: true, maxRetries: 3, baseDelayMs: 2000, httpIdleTimeoutMs: 300000 },
  me: { authenticated: true, expiresInMs: 600000, csrfToken: 'test' },
  settings: { profile: { displayName: 'User' }, appearance: { theme: 'light', greeting: true, thinking: 'expanded', tools: 'expanded' } },
  models: catalog, chats, search: [], prompt: { enabled: true, body: 'original' },
};

const button = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = page => page.getByRole('dialog');
const composer = page => page.getByRole('group', { name: i18n.chat.message, exact: true });
const message = page => composer(page).getByRole('textbox', { name: i18n.chat.message, exact: true });
const sidebar = page => page.getByRole('complementary');
const loading = root => root.getByRole('status', { name: i18n.chat.loading, exact: true });
const directory = page => dialog(page).locator('nav');
const category = (page, name) => button(directory(page), name).click();
const textAttachment = page => composer(page).getByRole('group', { name: i18n.ui.attachment }).getByText(/\.txt$/);
async function showSidebar(page) {
  const expand = button(page, i18n.chat.expandSidebar);
  await sidebar(page).or(expand).first().waitFor();
  if (!await sidebar(page).isVisible()) await expand.click();
}
async function conversationMenu(page, title) {
  await showSidebar(page);
  const row = sidebar(page).getByText(title, { exact: true });
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) await row.hover();
  await button(sidebar(page), i18n.ui.withMeta(i18n.chat.more, title)).click();
}
async function sessionSettings(page) {
  await conversationMenu(page, 'Plan');
  await page.getByRole('menuitem', { name: i18n.chat.settings }).click();
}
async function settings(page, title) {
  await showSidebar(page);
  await button(sidebar(page), i18n.chat.systemSettings).click();
  if (title) await category(page, title);
}
async function lightSite(t, onSend) {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
  const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
    highlight: new URL('highlight.min.js', vendor) });
  const server = createServer((req, res) => {
    if (onSend && req.url === '/api/send' && req.method === 'POST') return onSend(res);
    serve(req.url, res, req.headers['sec-fetch-dest'] === 'document');
  });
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
  page.setDefaultTimeout(6000);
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
  const modal = dialog(page);
  const action = name => button(modal, name);
  const pending = modal.getByRole('status');
  const greeting = page.getByRole('heading', { name: i18n.chat.greeting });
  const exception = page.getByRole('alert');
  const me = hold('me');
  await page.goto(base);
  await loading(page).waitFor();
  assert.equal(await message(page).count(), 0);
  assert.equal(await sidebar(page).count(), 0);
  me.release(failed);
  await exception.waitFor();
  assert.equal(await exception.getByRole('button').count(), 1);
  handlers.clear();
  const list = hold('chats');
  await button(exception, i18n.chat.retry).click();
  await button(page, i18n.search.global).waitFor();
  await loading(page).first().waitFor();
  assert.ok(await greeting.isHidden());
  await button(page, i18n.search.global).click();
  const query = modal.getByRole('searchbox');
  await query.fill('Plan');
  await loading(modal).first().waitFor();
  assert.ok(await modal.getByText(i18n.history.noResults).isHidden());
  list.release({ json: chats });
  await modal.getByText('Plan', { exact: true }).waitFor();
  assert.equal(await query.inputValue(), 'Plan');
  await query.fill(i18n.prompts.project);
  const late = hold('prompt');
  const match = modal.getByText(i18n.prompts.project, { exact: true });
  await match.click();
  await loading(modal.locator('[data-result]')).waitFor();
  await query.focus();
  await query.press('Enter');
  await match.click();
  await page.keyboard.press('Escape');
  assert.equal(late.count(), 1);
  late.release({ json: data.prompt });
  await greeting.waitFor();
  await settings(page, i18n.settings.workspace);
  assert.equal(await modal.locator('textarea').count(), 0);
  const edit = page.locator('[data-setting-key=prompt]');
  const read = hold('prompt');
  await edit.dblclick();
  await loading(edit).waitFor();
  assert.equal(read.count(), 1);
  assert.equal(await modal.locator('textarea').count(), 0);
  read.release(failed);
  await edit.getByRole('alert').waitFor();
  await edit.click();
  await edit.getByRole('alert').waitFor();
  assert.equal(read.count(), 2);
  assert.equal(await modal.getByRole('alert').count(), 1);
  handlers.delete('prompt');
  await edit.click();
  const input = modal.getByRole('textbox', { name: i18n.prompts.project });
  await input.fill('draft');
  handlers.set('prompt', () => failed);
  await input.blur();
  await modal.getByRole('alert').getByText(i18n.prompts.saveFailed).waitFor();
  assert.equal(await input.inputValue(), 'draft');
  assert.equal(await action(i18n.prompts.save).count(), 0);
  handlers.delete('prompt');
  await action(i18n.chat.retry).click();
  await modal.getByRole('alert').waitFor({ state: 'hidden' });
  await action(i18n.ui.back).click();
  await input.waitFor({ state: 'detached' });
  await action(i18n.ui.back).click();
  await category(page, i18n.settings.models);
  const catalogSearch = modal.getByPlaceholder(i18n.providers.searchCatalog);
  await catalogSearch.fill('Amazon');
  const connect = hold('provider-login');
  await page.getByText('Amazon Bedrock', { exact: true }).click();
  await action(i18n.settings.awsCredentials).click();
  await pending.waitFor();
  connect.release(failed);
  await action(i18n.login.reconnect).waitFor();
  const update = hold('models');
  handlers.set('provider-login', () => ({ body: '{"type":"end"}\n' }));
  await action(i18n.login.reconnect).click();
  await pending.waitFor();
  update.release(failed);
  await action(i18n.recovery.models).waitFor();
  assert.equal(await catalogSearch.inputValue(), 'Amazon');
  handlers.delete('models');
  await action(i18n.recovery.models).click();
  await action(i18n.recovery.models).waitFor({ state: 'detached' });
  assert.equal(update.count(), 1);
  await page.keyboard.press('Escape');
  await catalogSearch.fill('');
  await page.getByText('Anthropic', { exact: true }).click();
  const oauth = hold('provider-login');
  await action(i18n.login.claude).click();
  await pending.waitFor();
  oauth.release(failed);
  await action(i18n.recovery.authorize).waitFor();
  assert.equal(await modal.count(), 1);

  handlers.clear();
  const ws = hold('chats');
  await page.reload();
  await settings(page, i18n.settings.workspace);
  await loading(modal).waitFor();
  const count = modal.locator('[data-setting-key=chats]');
  assert.equal(await count.count(), 0);
  ws.release({ json: chats });
  assert.match(await count.innerText(), /1/);
  handlers.set('chats', () => failed);
  await page.reload();
  await showSidebar(page);
  await sidebar(page).getByRole('alert').waitFor();
  handlers.delete('chats');
  await button(sidebar(page), i18n.chat.retry).click();
  const session = hold('prompt');
  await sessionSettings(page);
  await loading(sidebar(page)).waitFor();
  session.release(failed);
  const notice = page.getByRole('region', { name: i18n.app.name }).getByText(i18n.prompts.loadFailed, { exact: true }).first();
  await notice.waitFor();
  await notice.waitFor({ state: 'detached', timeout: 10000 });
  handlers.delete('prompt');
  await sessionSettings(page);
  await modal.getByRole('textbox', { name: i18n.prompts.session }).waitFor();

  const models = hold('models');
  await page.reload();
  await settings(page, i18n.settings.models);
  await pending.waitFor();
  models.release(failed);
  await action(i18n.recovery.models).waitFor();
  await action(i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  await page.keyboard.press('Escape');
  const retryModels = button(composer(page), i18n.recovery.models);
  await retryModels.waitFor();
  await message(page).fill('draft');
  const reload = hold('models');
  await Promise.all([page.waitForRequest('**/api/models'), retryModels.dblclick()]);
  assert.equal(reload.count(), 1);
  assert.equal(await message(page).inputValue(), 'draft');
  assert.equal(await modal.count(), 0);
  reload.release({ json: catalog });
  await button(composer(page), i18n.chat.configureModel).waitFor();
  assert.equal(await message(page).inputValue(), 'draft');

  handlers.set('me', () => ({ json: { authenticated: false, csrfToken: 'guest' } }));
  await page.goto(base + 'login#expired');
  await button(exception, i18n.recovery.login).click();
  await page.getByLabel(i18n.access.password, { exact: true }).waitFor();
  const missing = await page.goto(base + 'removed');
  assert.equal(missing.status(), 404);
  await button(exception, i18n.recovery.back).waitFor();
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
  page.setDefaultTimeout(6000);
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
  const action = name => button(dialog(page), name);
  chats = { workspace: '/workspace', name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
  await page.goto(base);
  await settings(page, i18n.settings.models);
  await page.getByText('Amazon Bedrock', { exact: true }).click();
  await action(i18n.settings.awsCredentials).click();
  const field = dialog(page).getByRole('textbox');
  await action(i18n.login.reconnect).waitFor();
  assert.ok(await page.getByText(i18n.login.interrupted, { exact: true }).isVisible());
  assert.equal(await field.isDisabled(), false);
  await field.fill('work');
  await action(i18n.login.reconnect).click();
  await action(i18n.settings.awsCredentials).waitFor();
  assert.equal(calls, 2);
  assert.equal(await dialog(page).getByRole('alert').count(), 0);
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
  assert.equal(await dialog(page).getByRole('alert').count(), 0);
  assert.deepEqual(errors, []);

  const desktop = await browser.newPage({ viewport: { width: 1280, height: 844 }, colorScheme: 'light' });
  desktop.setDefaultTimeout(6000);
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
  await loading(sidebar(desktop)).waitFor();
  await settings(desktop, i18n.settings.workspace);
  await loading(dialog(desktop)).waitFor();
  pending.resolve();
  await button(dialog(desktop), i18n.recovery.sessions).waitFor();
  assert.equal(await sidebar(desktop).getByRole('alert').count(), 0);
  await button(dialog(desktop), i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  await sidebar(desktop).getByRole('alert').waitFor();
  assert.deepEqual(errors, []);
});

test('search uses the actual input across layout changes', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const hits = [{ id: 'one', turn: 'question', role: 'user', title: 'Plan', text: 'Search me', updatedAt: 0 }];
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.slice(5);
    return route.fulfill({ json: path === 'search' ? hits : data[path] ?? {} });
  });
  await page.goto(base);
  const greeting = page.getByText(i18n.chat.greeting, { exact: true });
  await greeting.waitFor();
  const fontSize = () => greeting.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const small = await fontSize();
  const modal = dialog(page);
  const input = modal.getByRole('searchbox');
  await button(page, i18n.search.global).click();
  await input.fill('Search');
  const result = modal.locator('[data-result] [role=button]').filter({ hasText: 'Search me' });
  await result.waitFor();
  const detail = i18n.search.question('Plan');
  assert.ok((await result.textContent()).includes(detail));
  await result.hover();
  const highlighted = modal.locator('[data-highlighted]');
  await highlighted.waitFor();
  await input.hover();
  await highlighted.waitFor({ state: 'hidden' });
  await input.press('ArrowDown');
  await highlighted.waitFor();
  for (const width of [1280, 860, 861, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(wide => !!document.querySelector('[role=dialog] kbd') === wide, width > 860);
    assert.equal(await input.inputValue(), 'Search');
    const box = await input.boundingBox();
    assert.ok(box.x >= 16 && box.y >= 16 && box.x + box.width < width);
    assert.ok(await input.evaluate(el => el === document.activeElement));
    assert.ok((await result.textContent()).includes(detail));
    assert.ok(await result.evaluate(el => el.hasAttribute('data-highlighted')));
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (width === 1280) assert.ok(await fontSize() > small);
    for (const event of [{ code: 'Enter', isComposing: true }, { code: '' }, { code: 'Enter', shiftKey: true }]) {
      await input.dispatchEvent('keydown', { key: 'Enter', ...event });
      assert.ok(await input.evaluate(el => el === document.activeElement));
    }
  }
  await input.fill(i18n.settings.theme);
  await input.press('Enter');
  await page.locator('[data-setting-key=theme]').waitFor();
  await button(modal, i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  await page.setViewportSize({ width: 1280, height: 844 });
  await button(page, i18n.search.global).click();
  await input.fill(i18n.settings.theme);
  await page.evaluate(() => Object.defineProperty(navigator, 'virtualKeyboard', {
    configurable: true, value: { boundingRect: { height: 240 } },
  }));
  await input.press('Enter');
  assert.ok(await input.evaluate(el => el === document.activeElement));
  await page.evaluate(() => { delete navigator.virtualKeyboard; });
  await modal.locator('[data-result]').first().dispatchEvent('pointermove', { pointerType: 'touch' });
  assert.equal(await modal.locator('[data-highlighted]').count(), 0);
  await input.press('ArrowDown');
  await modal.locator('[data-highlighted]').waitFor();
  await input.press('Enter');
  await page.locator('[data-setting-key=theme]').waitFor();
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
    page.setDefaultTimeout(6000);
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
    const side = () => showSidebar(page);
    const initial = hold('models');
    await page.goto(base);
    await settings(page, i18n.settings.models);
    const results = dialog(page);
    await results.getByRole('status').waitFor();
    initial.release({ json: models });
    const directorySearch = results.getByPlaceholder(i18n.providers.searchCatalog);
    await results.locator('[data-setting-key=custom]').waitFor();
    await directorySearch.fill('Sample');
    for (const size of mobile ? [320, 349, 350, 390] : [861, 1280]) {
      await page.setViewportSize({ width: size, height: 844 });
      const rowTitle = results.getByText('Sample', { exact: true });
      await rowTitle.waitFor();
      // Measure both elements in one frame while the viewport is changing.
      const [box, row] = await directorySearch.or(rowTitle).evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect().toJSON()));
      assert.ok(box && box.x >= 0 && box.x + box.width <= size);
      assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.equal(await directorySearch.inputValue(), 'Sample');
      assert.ok(row && box.x <= row.x && box.x + box.width >= row.x + row.width);
    }
    await page.setViewportSize({ width, height: 844 });
    await button(results, i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
    if (mobile) await button(sidebar(page), i18n.chat.create).click();
    const search = results.getByRole('searchbox');
    const history = hold('search');
    await page.keyboard.press('Control+k');
    const themeLabel = i18n.settings.theme;
    await search.waitFor();
    const searchFrame = async () => [await results.boundingBox(), await search.boundingBox()];
    const initialFrame = await searchFrame();
    await search.fill(themeLabel);
    const setting = results.getByText(themeLabel, { exact: true });
    await history.request;
    await setting.waitFor();
    await loading(results).waitFor();
    assert.deepEqual(await searchFrame(), initialFrame);
    await search.press('ArrowDown');
    history.release(failed);
    await results.getByText(i18n.search.historyFailed).waitFor();
    assert.deepEqual(await searchFrame(), initialFrame);
    assert.ok(await setting.isVisible());
    assert.equal(await results.getByText(i18n.history.noResults).count(), 0);
    const retry = hold('search');
    const retryRow = results.getByRole('button').filter({ hasText: i18n.chat.retry });
    const highlightedRetry = retryRow.and(results.locator('[data-highlighted]'));
    await search.press('ArrowDown');
    await highlightedRetry.waitFor();
    await search.press('ArrowUp');
    await highlightedRetry.waitFor({ state: 'hidden' });
    await retryRow.hover();
    await highlightedRetry.waitFor();
    await retryRow.click();
    assert.equal((await retry.request).postDataJSON().query, themeLabel);
    retry.release({ headers: { 'X-Search-Partial': '1' }, json: [{ id: 'late', role: 'title', title: themeLabel + ' result', text: '', updatedAt: 0 }] });
    await loading(results).waitFor({ state: 'detached' });
    await results.getByText(i18n.search.historyPartial).waitFor();
    assert.equal(await results.locator('[data-result]').count(), 3);
    const complete = hold('search');
    await retryRow.click();
    await complete.request;
    assert.equal(await results.locator('[data-result]').count(), 2);
    complete.release({ json: [] });
    await loading(results).waitFor({ state: 'detached' });
    assert.equal(await results.locator('[data-result]').count(), 1);
    assert.deepEqual(await searchFrame(), initialFrame);
    assert.equal(await results.locator('[data-highlighted]').getByText(themeLabel, { exact: true }).textContent(), themeLabel);
    await search.press('Enter');
    await page.locator('[data-setting-key=theme]').waitFor();
    await page.keyboard.press('Escape');
    if (mobile) await page.keyboard.press('Escape');

    const draft = message(page);
    const send = button(composer(page), i18n.chat.send);
    const fresh = async () => { await side(); await page.getByText(i18n.chat.create, { exact: true }).click(); };
    const original = '    first\n';
    await draft.fill(original);
    await fresh();
    assert.equal(await draft.inputValue(), original);
    const target = mobile ? draft : page.getByRole('heading', { name: i18n.chat.greeting });
    await target.evaluate(input => {
      const files = new DataTransfer();
      files.items.add(new File(['abc'], 'note.txt'));
      input.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }));
    });
    const upload = hold('upload');
    const first = hold('send');
    await send.click();
    await upload.request;
    await fresh();
    assert.equal(await draft.inputValue(), '');
    await draft.fill('second');
    upload.release({ json: { chat: 'first', token: 'file' } });
    const sent = (await first.request).postDataJSON();
    assert.deepEqual(sent.attachments, ['file']);
    assert.equal(sent.text, original);
    const second = hold('send');
    await send.click();
    await second.request;
    await fresh();
    await draft.fill('third');
    first.release(failed);
    second.release(failed);
    await side();
    const rows = sidebar(page).getByRole('group', { name: i18n.chat.recent });
    await rows.getByText(i18n.chat.unsent).nth(1).waitFor();
    await rows.getByText('first', { exact: true }).click();
    assert.equal(await draft.inputValue(), original);
    assert.equal(await textAttachment(page).textContent(), 'note.txt');
    const resend = hold('send');
    await send.click();
    const payload = (await resend.request).postDataJSON();
    assert.equal(payload.text, original);
    assert.deepEqual(payload.attachments, ['file']);
    await side();
    await rows.getByText('second', { exact: true }).click();
    assert.equal(await draft.inputValue(), 'second');
    assert.equal(await textAttachment(page).count(), 0);
    await fresh();
    resend.release({ body: [
      { type: 'chat', id: 'first' },
      { type: 'end', status: 'done', model, thinking: 'auto', messages: [{ role: 'user', text: 'first' }], paging: { ids: ['q1'] } },
    ].map(event => JSON.stringify(event) + '\n').join('') });
    await page.getByRole('status', { name: i18n.chat.running, includeHidden: true }).waitFor({ state: 'detached' });
    assert.equal(await draft.inputValue(), 'third');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sense:chat:/workspace')), null);
    await page.close();
  }
  assert.deepEqual(errors, []);
});

test('editing and catalog filters survive navigation and layout changes (light)', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const errors = [];
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: 'light' });
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    const provider = { id: 'sample', name: 'Sample', connected: true, supports: ['apikey'],
      models: ['Alpha', 'Beta', 'Gamma', 'Delta'].map(id => ({ id, name: id, enabled: true, levels: [] })) };
    const other = catalog.providers[1];
    const snapshot = { readOnly: false, providers: [provider, other], defaultModel: { provider: provider.id, id: 'Alpha' } };
    let refresh, branch;
    const writes = [];
    const first = Promise.withResolvers();
    await page.route('**/api/**', async route => {
      const key = new URL(route.request().url()).pathname.slice(5);
      if (key === 'models') return route.fulfill(refresh ? await refresh.promise : { json: snapshot });
      if (key === 'provider-login') return route.fulfill({ body: '{"type":"end"}\n' });
      if (key === 'default-model') {
        const model = route.request().postDataJSON();
        writes.push(model.id);
        if (model.id === 'Beta') await first.promise;
        if (model.id === 'Alpha') return route.fulfill(failed);
        return route.fulfill({ json: { ...snapshot, defaultModel: model } });
      }
      if (key === 'branch') return route.fulfill(branch ?? failed);
      if (key === 'send') return route.fulfill({ body: [
        { type: 'chat', id: 'edited' },
        { type: 'end', status: 'done', model: snapshot.defaultModel, thinking: 'auto',
          messages: [{ role: 'user', text: route.request().postDataJSON().text }], paging: { ids: ['q2'] } },
      ].map(event => JSON.stringify(event) + '\n').join('') });
      if (key === 'chat') return route.fulfill({ json: { messages: [{ role: 'user', text: 'question' }], paging: { ids: ['q'] } } });
      await route.fulfill({ json: data[key] ?? {} });
    });
    const side = () => showSidebar(page);
    await page.goto(base);
    const select = async title => { await side(); await page.getByText(title, { exact: true }).first().click(); };
    await select('Plan');
    const edit = page.getByRole('button', { name: i18n.chat.editQuestion, exact: true });
    await edit.click();
    const draft = page.getByRole('textbox', { name: i18n.chat.editQuestion });
    await draft.fill('revised');
    await select(i18n.chat.create);
    await select('Plan');
    assert.equal(await draft.inputValue(), 'revised');
    await Promise.all([page.waitForResponse('**/api/branch'), button(page, i18n.ui.confirm).click()]);
    await draft.and(page.locator(':not([readonly])')).waitFor();
    assert.equal(await draft.inputValue(), 'revised');
    await draft.press('Escape');
    await edit.click();
    assert.equal(await draft.inputValue(), 'question');
    branch = { json: { id: 'edited', messages: [], paging: { ids: [] } } };
    const original = '    question\n';
    await draft.fill(original);
    const [sent] = await Promise.all([page.waitForRequest('**/api/send'), button(page, i18n.ui.confirm).click()]);
    assert.equal(sent.postDataJSON().text, original);
    const bubble = page.locator('[data-message=user] [data-searchable]');
    assert.equal(await bubble.textContent(), original);
    assert.equal(await bubble.evaluate(node => getComputedStyle(node).whiteSpace), 'pre-wrap');
    await select(i18n.chat.create);
    await message(page).fill('ready');
    await settings(page, i18n.settings.models);
    const modal = dialog(page);
    const query = modal.getByPlaceholder(i18n.providers.searchCatalog);
    await query.fill('Sample');
    await modal.getByText('Sample', { exact: true }).click();
    await button(modal, i18n.custom.list).click();
    const cards = modal.getByRole('article');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 4);
    const filter = modal.getByPlaceholder(i18n.chat.searchModels);
    await filter.fill('Beta');
    assert.equal(await cards.count(), 1);
    for (const size of [861, 860, width]) {
      await page.setViewportSize({ width: size, height: 844 });
      await page.locator(`html[data-platform=${size <= 860 ? 'mobile' : 'desktop'}]`).waitFor({ state: 'attached' });
      assert.equal(await filter.inputValue(), 'Beta');
      await modal.getByRole('article', { name: 'Beta' }).waitFor();
      await directory(page).waitFor({ state: size > 860 ? 'visible' : 'hidden' });
      if (size > 860) {
        const rail = await directory(page).boundingBox();
        assert.ok((await filter.boundingBox()).x >= rail.x + rail.width);
        assert.equal(await button(directory(page), i18n.settings.models).getAttribute('aria-current'), 'page');
      }
    }
    await button(modal, i18n.ui.back).click();
    await button(modal, i18n.ui.back).click();
    assert.equal(await query.inputValue(), 'Sample');
    // Close the provider while its post-login catalog refresh is still pending.
    // A later visit must get fresh data but keep its own query, focus and page.
    await query.fill('Amazon');
    await modal.getByText(other.name, { exact: true }).click();
    refresh = Promise.withResolvers();
    await Promise.all([page.waitForRequest('**/api/models'), button(modal, i18n.settings.awsCredentials).click()]);
    await button(modal, i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
    await settings(page, i18n.settings.models);
    await query.fill('a');
    refresh.resolve({ json: { ...snapshot, providers: [provider, { ...other, connected: true }] } });
    await modal.getByText(i18n.providers.group(i18n.providers.statusOnline, 2), { exact: true }).waitFor();
    assert.equal(await query.inputValue(), 'a');
    assert.ok(await query.evaluate(el => document.activeElement === el));
    await button(modal, i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
    if (width === 390) await page.keyboard.press('Escape');
    assert.ok(await button(composer(page), i18n.chat.send).isEnabled());
    // Exercise adjacent write coalescing independently of the settings picker's busy state.
    const started = page.waitForRequest('**/api/default-model');
    const saved = page.evaluate(async snapshot => {
      const { modelActions } = await import('/frontend/models.js');
      const actions = modelActions(snapshot);
      const save = id => actions.saveDefault({ provider: 'sample', id });
      const beta = save('Beta');
      await Promise.resolve();
      const gamma = save('Gamma');
      const delta = save('Delta');
      await Promise.all([beta, gamma, delta]);
      try { await save('Alpha'); } catch { return snapshot.defaultModel.id; }
      throw new Error('Expected the last write to fail');
    }, snapshot);
    assert.equal((await started).postDataJSON().id, 'Beta');
    first.resolve();
    assert.equal(await saved, 'Delta');
    assert.deepEqual(writes, ['Beta', 'Delta', 'Alpha']);
    await page.close();
  }
  assert.deepEqual(errors, []);
});

test('stale list, independent composer drafts and interrupted sends (light)', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, colorScheme: 'light' });
  const errors = [], sent = [], receipts = [];
  page.setDefaultTimeout(6000);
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
  const draft = message(page), send = button(composer(page), i18n.chat.send);
  const saved = button(page, i18n.chat.switchDraft);
  const add = name => draft.evaluate((input, name) => {
    const files = new DataTransfer();
    files.items.add(new File(['abc'], name));
    input.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }));
  }, name);
  const retryButton = button(sidebar(page), i18n.chat.retry);
  await retryButton.waitFor();
  await Promise.all([page.waitForRequest('**/api/chats'), retryButton.click()]);
  await draft.fill('first');
  await send.click();
  await page.locator('[data-message=reply]').getByText('reply').waitFor();
  retry.resolve();
  await sidebar(page).getByText('Plan', { exact: true }).waitFor();
  assert.equal(lists, 3);
  await button(page, i18n.chat.quoteQuestion).first().click();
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
  const file = textAttachment(page);
  assert.equal(await file.textContent(), 'b.txt');
  await saved.click();
  assert.equal(await draft.inputValue(), 'contract');
  assert.equal(await file.textContent(), 'a.txt');
  assert.equal(await composer(page).getByRole('group', { name: i18n.chat.quote }).getByText('first').textContent(), 'first');
  await saved.click();
  const refreshed = page.waitForResponse('**/api/chat?*');
  await send.click();
  await refreshed;
  await page.getByRole('status', { name: i18n.chat.generating }).waitFor({ state: 'detached' });
  assert.equal(sent[2].text, 'quote');
  assert.deepEqual(sent[2].attachments, ['b.txt']);
  assert.deepEqual(receipts, [sent[2].key]);
  assert.equal(await draft.inputValue(), '');
  await saved.click();
  await send.click();
  await page.getByText(i18n.chat.sendUnknown, { exact: false }).first().waitFor();
  assert.equal(sent[3].text, '> first\n\ncontract');
  assert.deepEqual(sent[3].attachments, ['a.txt']);
  assert.equal(await draft.inputValue(), '');
  assert.equal(sent.length, 4);
  assert.deepEqual(errors, []);
});

test('lost receipt: reconcile only the matching saved draft, without flashing the model picker during polling', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(8000);
  const model = { provider: 'sample', id: 'chat' };
  const models = { readOnly: false, defaultModel: model, providers: [{ id: model.provider, name: 'Sample',
    connected: true, supports: ['apikey'], models: [{ id: model.id, name: 'Chat', enabled: true, levels: [] }] }] };
  const text = 'repeat '.repeat(12).trim();
  const keys = [], reads = [], poll = Promise.withResolvers(), finish = Promise.withResolvers();
  let busy = false, historyReads = 0, sentAt = 0;
  await page.route('**/api/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.slice(5);
    if (path === 'send' && req.method() === 'POST') {
      sentAt = historyReads;
      keys.push(req.postDataJSON().key);
      return route.fulfill({ body: '{"type":"chat","id":"one"}\n' }); // No final event.
    }
    if (path === 'send') {
      const key = url.searchParams.get('key');
      reads.push(key);
      if (key === keys[0]) return route.fulfill({ json: { status: 'unknown' } });
      if (reads.filter(k => k === key).length === 1) { busy = true; return route.abort('timedout'); }
      return route.fulfill({ json: { id: 'one', status: busy ? 'running' : key === keys[1] ? 'done' : 'failed' } });
    }
    if (path === 'chat') {
      historyReads++;
      if (busy && historyReads > sentAt + 1) { poll.resolve(); await finish.promise; busy = false; }
      return route.fulfill({ json: { model, busy, paging: { ids: ['q'] }, messages: [
        { role: 'user', text }, { role: 'assistant', text: busy ? 'working' : 'finished' },
      ] } });
    }
    return route.fulfill({ json: path === 'models' ? models : data[path] ?? {} });
  });
  await page.goto(base);
  const draft = message(page), send = button(composer(page), i18n.chat.send), swap = button(page, i18n.chat.switchDraft);
  await draft.fill(text);
  await send.click();
  await page.getByText('finished', { exact: true }).waitFor();
  await swap.waitFor();
  assert.equal(await swap.evaluate(el => {
    const range = document.createRange(); range.selectNodeContents(el.querySelector('span span'));
    return range.getClientRects().length;
  }), 1);
  await draft.fill(text);
  await send.click();
  await page.getByText('working', { exact: true }).waitFor();
  await draft.fill('next draft');
  await Promise.race([poll.promise, page.waitForTimeout(4000)]);
  assert.equal(historyReads, 3);
  assert.equal(await composer(page).getByRole('combobox').getAttribute('aria-busy'), null);
  finish.resolve();
  await page.getByText('finished', { exact: true }).waitFor();
  assert.equal(await draft.inputValue(), 'next draft');
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
  await swap.click();
  assert.equal(await draft.inputValue(), text);
  await swap.click();
  assert.equal(await draft.inputValue(), 'next draft');
  assert.equal(reads.filter(key => key === keys[1]).length, 3);

  // Running is not a terminal receipt: a later provider failure must not lose the draft.
  await send.click();
  await page.getByText('working', { exact: true }).waitFor();
  await draft.fill('do not overwrite');
  const preview = page.getByText(i18n.chat.draftPreview(i18n.chat.unsent, 'next draft'), { exact: true });
  await preview.waitFor();
  assert.equal(await draft.inputValue(), 'do not overwrite');
  await swap.click();
  assert.equal(await draft.inputValue(), 'next draft');
});

test('dense history keeps collapsed bodies lazy, restores reads and fills short pages without an extra click', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [], reads = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const preferences = structuredClone(data.settings);
  preferences.appearance.tools = 'collapsed';
  const sessions = ['Dense', 'Short'].map(id => ({ id, title: id, updatedAt: 1 }));
  const tools = Array.from({ length: 180 }, (_, n) => ({ role: 'tool', id: `call${n}`, name: `tool${n}`,
    args: { n }, text: `output-${n}`, status: 'done' }));
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    const key = pathname.slice(5);
    if (key === 'settings') {
      if (route.request().method() === 'POST') Object.assign(preferences.appearance, route.request().postDataJSON().appearance);
      return route.fulfill({ json: preferences });
    }
    if (key === 'chats') return route.fulfill({ json: { ...chats, chats: sessions } });
    if (key === 'search') return route.fulfill({ json: [
      { id: 'Dense', title: 'Dense', role: 'assistant', turn: 'past', updatedAt: 1, text: 'reply-past' },
    ] });
    if (key !== 'chat') return route.fulfill({ json: data[key] ?? {} });
    const dense = searchParams.get('id') === 'Dense', before = searchParams.get('before');
    reads.push([searchParams.get('id'), before]);
    const id = dense ? (before ? 'past' : 'dense') : (before ? 'older' : 'short');
    return route.fulfill({ json: { busy: false, model: null, paging: { ids: [id], before: before ? null : id },
      messages: [{ role: 'user', text: `ask-${id}` }, ...(id === 'dense' ? tools : []), { role: 'assistant', text: `reply-${id}` }] } });
  });
  await page.goto(base);
  const select = name => sidebar(page).getByText(name, { exact: true }).click();
  await select('Dense');
  const reply = page.locator('[data-message=reply]');
  const last = button(reply, i18n.ui.withMeta('tool179', i18n.chat.toolStatus.done));
  await last.waitFor();
  assert.equal(await reply.locator('pre').count(), 0);
  await last.click();
  await reply.getByText('output-179', { exact: true }).waitFor();
  assert.equal(await reply.locator('pre').count(), 2);
  const trigger = await last.elementHandle();
  const older = button(page, i18n.history.before);
  await older.evaluate(el => el.click());
  await reply.getByText('reply-past', { exact: true }).waitFor();
  await page.getByText('reply-dense', { exact: true }).scrollIntoViewIfNeeded();
  await select('Short');
  await page.getByText('reply-older', { exact: true }).waitFor();
  const replies = await reply.locator('[data-searchable]').allTextContents();
  assert.deepEqual(replies.map(text => text.trim()), ['reply-older', 'reply-short']);
  assert.equal(await trigger.evaluate(node => node.isConnected), false);
  await select('Dense');
  await reply.getByText('output-179', { exact: true }).waitFor();
  assert.equal(await trigger.evaluate(node => node.isConnected), true);
  assert.equal(await last.getAttribute('aria-expanded'), 'true');
  assert.equal(await reply.getByText('reply-past', { exact: true }).count(), 0);
  await button(page, i18n.search.global).click();
  await dialog(page).getByRole('searchbox').fill('reply-past');
  await dialog(page).locator('[data-result] [role=button]').filter({ hasText: 'reply-past' }).click();
  await page.waitForFunction(() => CSS.highlights.get('sense-match')?.size > 0);
  await page.getByText('reply-dense', { exact: true }).scrollIntoViewIfNeeded();
  await select('Short');
  await select('Dense');
  await older.evaluate(el => el.click());
  await reply.getByText('reply-past', { exact: true }).waitFor();
  // A detached message tree must use the latest account preference on return.
  await select('Short');
  const s = i18n.settings;
  await settings(page, s.appearance);
  const toolsMode = dialog(page).getByRole('radiogroup', { name: s.toolDetails });
  await Promise.all([page.waitForResponse('**/api/settings'), toolsMode.getByRole('radio', { name: s.off }).click()]);
  assert.equal(preferences.appearance.tools, 'off');
  await button(dialog(page), i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  await select('Dense');
  await reply.getByText('reply-dense', { exact: true }).waitFor();
  assert.equal(await last.count(), 0);
  assert.equal(await reply.locator('pre').count(), 0);
  assert.equal(reads.filter(([id]) => id === 'Dense').length, 2);
  assert.equal(reads.filter(([, before]) => before === 'short').length, 1);
  assert.deepEqual(errors, []);
});

test('streaming shows one visible progress cue and keeps activity labels accessible', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { chat, settings, ui } = i18n;
  let push;
  const { browser, base } = await lightSite(t, res => {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    push = event => {
      res.write(JSON.stringify(event) + '\n');
      if (event.type === 'end') res.end();
    };
    push({ type: 'chat', id: 'new' });
  });
  const model = { provider: 'sample', id: 'chat' };
  const models = { readOnly: false, defaultModel: model, providers: [{ id: model.provider, name: 'Sample',
    connected: true, supports: ['apikey'], models: [{ id: model.id, name: 'Chat', enabled: true, thinking: true, defaultThinking: 'high', levels: ['low', 'high'] }] }] };
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(8000);
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.slice(5);
    if (path === 'send') return route.continue();
    return route.fulfill({ json: path === 'models' ? models : path === 'chats' ? { ...chats, chats: [] } : data[path] ?? {} });
  });
  await page.goto(base);
  const reply = page.locator('[data-message=reply]');
  const progress = root => root.getByRole('status', { name: chat.generating, exact: true });
  const dots = progress(reply), side = progress(sidebar(page));
  await message(page).fill('test activity');
  await Promise.all([page.waitForResponse('**/api/send'), button(composer(page), chat.send).click()]);
  await dots.waitFor();
  await side.waitFor();
  assert.equal(await sidebar(page).getByText(chat.generating, { exact: true }).count(), 0);
  assert.equal(await side.evaluate(el => getComputedStyle(el).opacity), '1');
  assert.equal(await dots.evaluate(el => el.getAnimations({ subtree: true }).length), 3);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await dots.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  const pickers = composer(page).locator('[data-picker]');
  assert.deepEqual(await pickers.evaluateAll(els => els.map(el => [el.disabled, getComputedStyle(el).backgroundColor])),
    [[true, 'rgba(0, 0, 0, 0)'], [true, 'rgba(0, 0, 0, 0)']]);
  push({ type: 'thinking', text: 'reasoning detail' });
  await button(reply, ui.withMeta(settings.showThinking, chat.generating)).waitFor();
  assert.equal(await dots.count(), 0);
  await reply.getByText(chat.thinkingBadge, { exact: true }).waitFor();
  push({ type: 'tool', id: 'one', name: 'read', status: 'running', args: {}, text: '' });
  await button(reply, ui.withMeta('read', chat.toolStatus.running)).waitFor();
  assert.equal(await dots.count(), 0);
  await button(reply, settings.showThinking).click();
  await reply.getByText('reasoning detail').waitFor({ state: 'hidden' });
  push({ type: 'result', id: 'one', status: 'done', text: 'result' });
  await dots.waitFor();
  const result = button(reply, ui.withMeta('read', chat.toolStatus.done));
  assert.equal(await result.innerText(), 'read');
  await result.getByTitle(chat.toolStatus.done).waitFor();
  push({ type: 'delta', text: 'streamed answer' });
  await dots.waitFor({ state: 'detached' });
  await reply.getByText('streamed answer').waitFor();
  push({ type: 'end', status: 'done', model, paging: { ids: ['q'] }, messages: [
    { role: 'user', text: 'test activity' }, { role: 'assistant', text: 'streamed answer' },
  ] });
  await side.waitFor({ state: 'detached' });
  await button(reply, chat.copyReply).waitFor();
});

test('native chat controls retain Pi usage, templates and global resources', { skip: !process.env.CHROMIUM_PATH }, async t => {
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
    const errors = [], changes = [];
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const request = route.request();
      const key = new URL(request.url()).pathname.slice(5);
      if (request.method() === 'POST' && ['mcp', 'templates'].includes(key)) changes.push(request.postDataJSON());
      return route.fulfill({ json: responses[key] ?? {} });
    });
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto(base);
    await page.getByRole('heading', { name: i18n.chat.greeting }).waitFor();
    await showSidebar(page);
    await sidebar(page).getByText('Plan', { exact: true }).click();
    await page.locator('[data-message=user]').getByText('Question').waitFor();
    await page.locator('[data-message=reply]').getByText('Reply', { exact: true }).waitFor();
    await sessionSettings(page);
    const panel = page.getByRole('dialog', { name: i18n.chat.settings });
    await panel.getByRole('heading', { name: i18n.usage.title }).waitFor();
    await panel.getByText('250 / 1,000 (25%)', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    if (width === 390) await page.keyboard.press('Escape');
    const input = message(page);
    await input.fill('/');
    await button(i18n.templates.create).click();
    await page.getByLabel(i18n.templates.name, { exact: true }).fill('summary');
    await page.getByLabel(i18n.templates.body).fill('Summarize $1');
    await button(i18n.templates.saveReload).click();
    await composer(page).getByText('/review', { exact: true }).waitFor();
    assert.deepEqual(changes.shift(), { name: 'summary', markdown: 'Summarize $1' });
    await input.fill('/re');
    await composer(page).getByText('/review', { exact: true }).click();
    assert.equal(await input.inputValue(), '/review ');
    await settings(page, i18n.workspace.extensions);
    await page.getByRole('radio', { name: i18n.skills.title }).click();
    await button(i18n.skills.details).click();
    await page.getByText(skill.body).waitFor();
    if (width === 390) await page.keyboard.press('Escape');
    await category(page, i18n.mcp.title);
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

test('desktop settings: navigating from a nested page respects drafts and keeps directory search', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(6000);
  await page.route('**/api/**', route => route.fulfill({ json: data[new URL(route.request().url()).pathname.slice(5)] ?? {} }));
  await page.goto(base);
  await settings(page, i18n.settings.models);
  const modal = dialog(page);
  await modal.locator('[data-setting-key=custom]').click();
  const name = modal.getByLabel(i18n.custom.providerName, { exact: true });
  await name.fill('Draft');
  const search = directory(page).getByRole('searchbox');
  await search.fill(i18n.settings.appearance);
  const confirm = page.getByRole('alertdialog');
  await category(page, i18n.settings.appearance);
  await button(confirm, i18n.chat.cancel).click();
  assert.equal(await name.inputValue(), 'Draft');
  await category(page, i18n.settings.appearance);
  await button(confirm, i18n.chat.discard).click();
  await name.waitFor({ state: 'detached' });
  await modal.getByText(i18n.settings.theme, { exact: true }).waitFor();
  assert.equal(await search.inputValue(), i18n.settings.appearance);
  assert.ok(await button(modal, i18n.ui.back).isHidden());
});

test('settings search lands on read-only status and waits for advanced settings before focusing', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const writes = [];
  page.setDefaultTimeout(8000);
  await page.route('**/api/**', route => {
    const req = route.request(), path = new URL(req.url()).pathname.slice(5);
    if (req.method() === 'POST' && !['search', 'diagnostics'].includes(path)) writes.push(path);
    return route.fulfill({ json: data[path] ?? {} });
  });
  await page.goto(base);
  await button(page, i18n.search.global).click();
  const modal = dialog(page);
  await modal.getByRole('searchbox').fill(i18n.workspace.switchWorkspace);
  await modal.getByText(i18n.workspace.switchWorkspace, { exact: true }).click();
  const row = modal.locator('[data-setting-key=switch]');
  await row.getByText(i18n.unsupported.notSupported).waitFor();
  assert.ok(await row.evaluate(node => node === document.activeElement));
  assert.equal(await row.getByRole('button').count(), 0);
  await page.reload();
  await button(page, i18n.search.global).click();
  await modal.getByRole('searchbox').fill(i18n.settings.retries);
  await modal.getByText(i18n.settings.retries, { exact: true }).click();
  await modal.locator('[data-setting-key=maxRetries] input:focus').waitFor();
  assert.equal(await modal.getByRole('textbox', { name: i18n.settings.retries }).inputValue(), '3');
  assert.deepEqual(writes, []);
});

test('mobile settings: grouped home, inline changes, provider permissions and model editor', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [], writes = [], preferences = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  const { settings: s, providers: p, custom: c, security, workspace: w } = i18n;
  const advanced = { ...data.advanced };
  const model = { id: 'sample-v1', name: 'Sample', manual: true, enabled: false, image: true, thinking: true,
    levels: ['off', 'low', 'high'], contextWindow: 128000, maxTokens: 8192, cost: { input: 0, output: 1 } };
  const provider = { id: 'anthropic', name: 'Anthropic', supports: ['oauth', 'apikey'], models: [model], connected: false };
  const models = { providers: [provider], defaultModel: null, readOnly: false };
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(5);
    if (path === 'advanced') {
      if (request.method() === 'POST') {
        const { key, value } = request.postDataJSON();
        if (key === 'reset') Object.assign(advanced, data.advanced);
        else advanced[key] = value;
      }
      return route.fulfill({ json: advanced });
    }
    if (path === 'settings' && request.method() === 'POST') preferences.push(request.postDataJSON());
    if (path === 'provider-catalog') {
      const change = request.postDataJSON();
      writes.push(change);
      if (change.op === 'models') Object.assign(model, change.models[0]);
      if (change.op === 'removeModel') provider.models = [];
    }
    return route.fulfill({ json: path === 'models' || path === 'provider-catalog' ? models : data[path] ?? {} });
  });
  const modal = dialog(page);
  const button = name => modal.getByRole('button', { name, exact: true });
  const back = () => button(i18n.ui.back).click();
  const open = async () => {
    await page.goto(base);
    await settings(page);
    await directory(page).waitFor();
  };
  await open();
  const home = directory(page);
  assert.deepEqual(await home.getByRole('button').allTextContents(), [s.user, s.appearance, s.general,
    s.models, s.voice, w.extensions, i18n.mcp.title, s.workspace, s.privacy, security.title, s.advanced, s.about]);
  const search = home.getByRole('searchbox');
  await button(s.user).click();
  const username = modal.getByRole('textbox', { name: s.displayName, exact: true });
  assert.equal(await username.inputValue(), i18n.chat.user);
  await username.fill('Reader');
  assert.deepEqual(preferences, []);
  await Promise.all([page.waitForResponse('**/api/settings'), username.press('Enter')]);
  assert.deepEqual(preferences, [{ profile: { displayName: 'Reader' } }]);
  assert.equal(await button(i18n.prompts.save).count(), 0);
  await back();
  await search.fill(s.toolDetails);
  await search.press('Enter');
  await modal.locator('[data-setting-key=toolDetails] :focus').waitFor();
  await back();
  assert.equal(await search.inputValue(), s.toolDetails);
  await search.press('Escape');
  assert.equal(await search.inputValue(), '');
  await search.fill(s.appearance);
  await search.press('ArrowDown');
  assert.ok(await button(s.appearance).evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  for (const label of [s.showThinking, s.toolDetails]) {
    const options = modal.getByRole('radiogroup', { name: label });
    assert.equal(await options.getByRole('radio').count(), 3);
    assert.ok(await options.getByRole('radio', { name: s.expanded }).isChecked());
  }
  const radio = modal.getByRole('radio', { name: s.dark });
  const before = await radio.boundingBox();
  await Promise.all([page.waitForResponse('**/api/settings'), radio.click()]);
  assert.deepEqual(preferences.at(-1), { appearance: { theme: 'dark' } });
  await page.locator('html[data-sense-theme=dark] [role=dialog] [data-sense-theme=dark]:visible').waitFor();
  assert.deepEqual(await radio.boundingBox(), before);
  await Promise.all([page.waitForResponse('**/api/settings'),
    modal.getByRole('radiogroup', { name: s.toolDetails }).getByText(s.off).click()]);
  assert.deepEqual(preferences.at(-1), { appearance: { tools: 'off' } });
  await back();
  assert.ok(await button(s.appearance).evaluate(node => node === document.activeElement));
  await home.getByRole('button', { name: i18n.ui.clear }).click();
  assert.ok(await search.evaluate(node => !!node.closest('[data-sense-theme=dark]')));
  await button(s.workspace).click();
  await modal.getByText(data.chats.name, { exact: true }).waitFor();
  await modal.getByText(w.blocked, { exact: true }).waitFor();
  assert.equal(await modal.getByRole('textbox', { name: w.name, exact: true }).count(), 0);
  assert.equal(await modal.getByRole('radiogroup', { name: w.trustPolicy }).count(), 0);
  assert.ok(await button(w.copyDirectory).isEnabled());
  await back();
  await button(security.title).click();
  const update = button(security.update), logout = button(security.logout);
  await modal.getByText(i18n.unsupported.action(security.change)).waitFor();
  assert.ok(await update.isDisabled());
  assert.equal(await modal.locator('input[type=password]').count(), 0);
  assert.equal(await modal.getByRole('combobox').count(), 0);
  await modal.locator('[data-setting-key=duration]').getByText(security.until('')).waitFor();
  assert.equal(await modal.locator('[data-setting-key=logout]').textContent(), security.logout);
  const centered = async locator => {
    const rect = await locator.boundingBox();
    assert.ok(Math.abs(rect.x + rect.width / 2 - page.viewportSize().width / 2) < 1);
    return rect.y;
  };
  assert.ok(await centered(update) < await centered(logout));
  await logout.click();
  const leave = page.getByRole('alertdialog');
  await leave.getByText(security.logoutText).waitFor();
  await leave.getByRole('button', { name: i18n.chat.cancel }).click();
  await leave.waitFor({ state: 'hidden' });
  assert.ok(await logout.isEnabled());
  await back();
  await button(s.advanced).click();
  await modal.getByText(i18n.advanced.warmHint).waitFor();
  const amount = modal.getByRole('textbox', { name: s.retries });
  await amount.fill('-1');
  await amount.blur();
  await modal.getByRole('alert').waitFor();
  assert.equal(await amount.inputValue(), '-1');
  await amount.fill('11');
  await Promise.all([page.waitForResponse('**/api/advanced'), amount.blur()]);
  await modal.locator('[data-setting-key=maxRetries] input:enabled').waitFor();
  await back();
  await button(s.advanced).click();
  assert.equal(await amount.inputValue(), '11');
  const reset = button(i18n.advanced.reset);
  const resetBox = await reset.boundingBox();
  assert.equal(resetBox.width, (await modal.locator('[data-setting-key=retryTimeout]').boundingBox()).width);
  assert.ok(resetBox.height >= 48);
  await reset.click();
  const resetDialog = page.getByRole('alertdialog');
  await resetDialog.getByRole('button', { name: i18n.advanced.reset }).click();
  await resetDialog.waitFor({ state: 'hidden' });
  assert.equal(preferences.length, 3);
  assert.equal(await amount.inputValue(), '3');
  assert.equal(await button(i18n.prompts.save).count(), 0);
  await back();
  const fieldStyle = field => field.evaluate(node => {
    const { x, y, height, width } = node.getBoundingClientRect();
    const { borderRadius, fontSize, backgroundColor, paddingLeft } = getComputedStyle(node);
    return { x, y, width, height, borderRadius, fontSize, backgroundColor, paddingLeft };
  });
  const homeStyle = await fieldStyle(search);
  await button(s.models).click();
  assert.deepEqual(await fieldStyle(modal.getByPlaceholder(p.searchCatalog)), homeStyle);
  assert.equal(await modal.getByText(p.group(p.statusOffline, 1)).count(), 0);
  const customRow = modal.locator('[data-setting-key=custom]');
  await customRow.waitFor();
  assert.ok((await customRow.boundingBox()).y > (await modal.getByText('Anthropic', { exact: true }).boundingBox()).y);
  await modal.getByText('Anthropic', { exact: true }).click();
  await button(p.keyLogin).click();
  await modal.getByPlaceholder(p.apiKey, { exact: true }).fill('sample-key');
  assert.ok(await button(p.connect).isEnabled());
  await back();
  await button(c.list).click();
  assert.ok(await modal.getByRole('switch').isDisabled());
  assert.ok(await button(i18n.models.edit).isDisabled());
  assert.equal(await button(i18n.models.edit).evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.ok(await button(i18n.models.delete).isDisabled());
  await back(); await back();
  await modal.getByText(p.custom, { exact: true }).click();
  await modal.getByText(p.temporaryLogo).waitFor();
  assert.ok(await button(i18n.models.classify).isDisabled());
  await button(p.addRow).click();
  await modal.getByLabel(p.headerName).waitFor();
  await button(p.addModel).click();
  assert.equal(await modal.getByLabel(i18n.models.id, { exact: true }).count(), 2);
  assert.deepEqual(writes, []);
  Object.assign(provider, { connected: true, authMode: 'apikey', connection: 'apikey', removable: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await open();
  await button(s.models).click();
  await modal.getByText(p.group(p.statusOnline, 1)).waitFor();
  await modal.getByText('Anthropic', { exact: true }).click();
  await button(p.changeKey).waitFor();
  await button(p.deleteKey).waitFor();
  await button(c.list).click();
  const query = modal.getByPlaceholder(i18n.chat.searchModels);
  await query.fill('sample');
  await button(i18n.models.edit).click();
  await modal.getByLabel(i18n.models.name, { exact: true }).fill('Sample edited');
  assert.ok(await button(i18n.models.classify).isDisabled());
  await button(s.image).click();
  await back();
  const discard = page.getByRole('alertdialog');
  await discard.getByRole('button', { name: i18n.chat.cancel }).click();
  assert.equal(await modal.getByLabel(i18n.models.name, { exact: true }).inputValue(), 'Sample edited');
  assert.deepEqual(writes, []);
  await button(i18n.prompts.save).click();
  await modal.getByRole('article', { name: 'Sample edited' }).waitFor();
  assert.equal(await query.inputValue(), 'sample');
  assert.equal(writes[0].previousId, model.id);
  assert.equal(writes[0].models[0].image, false);
  assert.ok(!('classifier' in writes[0].models[0]));
  assert.equal(await modal.getByRole('article').getByText(i18n.models.classify).count(), 0);
  assert.deepEqual(writes[0].models[0].cost, { input: 0, output: 1 });
  assert.equal(await modal.getByRole('article').getByText(i18n.ui.missing, { exact: true }).count(), 2);
  await modal.getByRole('article').getByText(i18n.models.dollars(0), { exact: true }).waitFor();
  assert.ok(await modal.getByRole('article').evaluate(node => node.scrollWidth <= node.clientWidth));
  await button(i18n.models.delete).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByText(i18n.chat.cancel, { exact: true }).click();
  assert.equal(writes.length, 1);
  await button(i18n.models.delete).click();
  await confirm.getByRole('button', { name: i18n.models.delete }).click();
  await modal.getByRole('article').waitFor({ state: 'detached' });
  assert.equal(writes[1].op, 'removeModel');
  await button(i18n.ui.closeTitle(i18n.chat.systemSettings)).click();
  assert.equal(await modal.count(), 0);
  assert.deepEqual(errors, []);
});

test('chat menus preserve danger and keyboard selection on either side of the search threshold', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);
  const { chat, ui } = i18n;
  const provider = { id: 'sample', name: 'Sample', connected: true, supports: ['apikey'],
    models: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].map(id => ({ id, name: id, enabled: true,
      thinking: true, levels: ['off', 'low', 'high'], defaultThinking: 'high' })) };
  const models = { providers: [provider], defaultModel: { provider: provider.id, id: 'Alpha' }, readOnly: false };
  await page.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    if (key === 'send') return route.fulfill(failed);
    return route.fulfill({ json: key === 'models' ? models : data[key] ?? {} });
  });
  await page.goto(base);
  await conversationMenu(page, 'Plan');
  const remove = page.getByRole('menuitem', { name: chat.deleteChat });
  await remove.hover();
  assert.ok(await remove.evaluate(node => node.hasAttribute('data-destructive')));
  await page.keyboard.press('Escape');
  const picker = name => composer(page).getByLabel(ui.withMeta(chat.selectModel, name), { exact: true });
  const search = page.getByPlaceholder(chat.searchModels);
  await picker('Alpha').press('Enter');
  await page.getByRole('option', { name: 'Alpha' }).waitFor();
  assert.equal(await search.count(), 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await picker('Beta').waitFor();
  await button(composer(page), ui.withMeta(chat.thinking, chat.high)).waitFor();
  await message(page).fill('sample');
  const [sent] = await Promise.all([page.waitForRequest('**/api/send'), message(page).press('Enter')]);
  assert.equal(sent.postDataJSON().thinking, 'auto');
  provider.models.push({ ...provider.models[0], id: 'Zeta', name: 'Zeta' });
  await page.reload();
  await picker('Alpha').press('Enter');
  await search.waitFor();
  const frame = async () => [await search.boundingBox(), await page.getByRole('listbox').boundingBox()];
  const before = await frame();
  await search.fill('missing');
  await page.getByText(i18n.providers.noMatches).waitFor();
  assert.deepEqual(await frame(), before);
  await search.fill('');
  await page.getByRole('option', { name: 'Alpha' }).waitFor();
  await search.pressSequentially('Zet');
  await page.getByRole('option', { name: 'Alpha' }).waitFor({ state: 'hidden' });
  assert.deepEqual(await frame(), before);
  assert.equal(await page.getByRole('option').count(), 1);
  assert.ok(await search.evaluate(node => node === document.activeElement));
  await search.press('Enter');
  await picker('Zeta').waitFor();
  await button(composer(page), ui.withMeta(chat.thinking, chat.high)).click();
  await page.getByRole('menuitem', { name: chat.low, exact: true }).click();
  await message(page).fill('sample');
  const [explicit] = await Promise.all([page.waitForRequest('**/api/send'), message(page).press('Enter')]);
  assert.equal(explicit.postDataJSON().thinking, 'low');
});

test('conversation export changes pages without moving the menu or losing the return target', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const { chat, ui, unsupported } = i18n;
  const page = await browser.newPage({ viewport: { width: 393, height: 706 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(15000);
  const list = { ...chats, chats: Array.from({ length: 10 }, (_, i) => ({ title: `Plan ${i}`, id: `s${i}`, updatedAt: 10 - i })) };
  list.chats.push({ title: 'Archive', id: 'archived', updatedAt: 0, archived: true });
  await page.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    return route.fulfill({ json: key === 'chats' ? list : data[key] ?? {} });
  });
  await page.goto(base);
  await showSidebar(page);
  const menu = page.getByRole('menu');
  const option = name => menu.getByRole('menuitem', { name, exact: true });
  const more = i => button(sidebar(page), ui.withMeta(chat.more, `Plan ${i}`));
  const enter = option(chat.exportChat);
  const back = option(ui.withMeta(ui.back, chat.exportChat));
  const focused = locator => locator.and(page.locator(':focus')).waitFor();
  const frame = () => menu.evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [node.dataset.side, x, y, width, height];
  });
  await more(5).waitFor();
  await page.evaluate(() => document.fonts.ready);
  // A shorter popup would fit below this trigger, flipping the menu on entry.
  for (const [index, side] of [[3, 'bottom'], [5, 'top']]) {
    await more(index).tap();
    await enter.waitFor();
    assert.equal(await menu.getByRole('separator').count(), 2);
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(),
      [chat.rename, chat.favorite, chat.settings, chat.compact, chat.exportChat, chat.archive, chat.deleteChat]);
    const before = await frame();
    assert.equal(before[0], side);
    await enter.tap();
    await focused(option(chat.formats.markdown));
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), [chat.exportChat, ...Object.values(chat.formats)]);
    assert.equal(await menu.getByRole('separator').count(), 1);
    assert.deepEqual(await frame(), before);
    await back.tap();
    await focused(enter);
    assert.deepEqual(await frame(), before);
    await page.keyboard.press('ArrowRight');
    await focused(option(chat.formats.markdown));
    await page.keyboard.press('ArrowDown');
    await focused(option(chat.formats.json));
    await page.keyboard.press('ArrowLeft');
    await focused(enter);
    await page.keyboard.press('Enter');
    await focused(option(chat.formats.markdown));
    await page.keyboard.press('Escape');
    await focused(enter);
    await page.keyboard.press('Escape');
    await focused(more(index));
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await more(3).tap();
  await enter.waitFor();
  const large = await frame();
  await enter.tap();
  await back.waitFor();
  assert.deepEqual(await frame(), large);
  assert.equal(await menu.count(), 1);
  await page.setViewportSize({ width: 390, height: 360 });
  await back.tap();
  await focused(enter);
  await enter.tap();
  await focused(option(chat.formats.markdown));
  assert.ok(await back.evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }));
  await option(chat.formats.pdf).tap();
  await menu.waitFor({ state: 'detached' });
  await page.getByText(unsupported.action(chat.exportChat), { exact: true }).first().waitFor();
  await more(3).tap();
  await enter.waitFor();
  assert.equal(await back.count(), 0);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 393, height: 706 });
  await settings(page, i18n.settings.privacy);
  const modal = dialog(page);
  await modal.locator('[data-setting-key=archive]').tap();
  await button(modal, i18n.history.select).tap();
  await modal.getByText('Archive', { exact: true }).tap();
  await button(modal, i18n.history.export).tap();
  await option(chat.formats.markdown).waitFor();
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), Object.values(chat.formats));
  assert.equal(await menu.locator('svg').count(), 0);
  await option(chat.formats.pdf).tap();
  await menu.waitFor({ state: 'detached' });
});

test('provider errors follow changes in sibling rows and header replacement requirements', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);
  const { providers: p, models: m } = i18n;
  const provider = { id: 'sample', name: 'Sample', connected: true, supports: ['apikey'], custom: true,
    baseUrl: 'https://example.org', protocol: 'openai-completions', headerNames: ['X-Existing'], models: [] };
  await page.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    return route.fulfill({ json: ['models', 'provider-catalog'].includes(key) ? { ...catalog, providers: [provider] } : data[key] ?? {} });
  });
  await page.goto(base);
  await settings(page, i18n.settings.models);
  const modal = dialog(page);
  const action = label => button(modal, label).click();
  await modal.getByText(provider.name, { exact: true }).click();
  await action(p.addRow);
  await action(i18n.prompts.save);
  const replace = modal.getByText(p.replaceHeaders, { exact: true });
  assert.equal(await replace.count(), 2);
  await action(p.removeHeader);
  assert.equal(await replace.count(), 1);
  await action(p.addModel);
  await action(p.addModel);
  const ids = modal.getByLabel(m.id, { exact: true });
  await ids.first().fill('same');
  await ids.last().fill('same');
  await action(i18n.prompts.save);
  const duplicate = modal.getByText(m.duplicateId);
  await duplicate.waitFor();
  await ids.first().fill('other');
  await duplicate.waitFor({ state: 'hidden' });
  await ids.first().fill('same');
  await duplicate.waitFor();
  await button(modal, m.removeModel).first().click();
  await duplicate.waitFor({ state: 'hidden' });
  await modal.getByRole('switch', { name: p.replaceHeaders }).click();
  for (const key of ['X-Test', 'x-test']) {
    await action(p.addRow);
    await modal.getByLabel(p.headerName, { exact: true }).last().fill(key);
    await modal.getByLabel(p.headerValue, { exact: true }).last().fill('value');
  }
  await modal.getByText(p.duplicateHeader).waitFor();
  await modal.getByLabel(p.headerName, { exact: true }).first().fill('X-Other');
  await modal.getByText(p.duplicateHeader).waitFor({ state: 'hidden' });
  const [saved] = await Promise.all([page.waitForRequest('**/api/provider-catalog'), action(i18n.prompts.save)]);
  assert.deepEqual(saved.postDataJSON().headers.map(entry => entry.key), ['X-Other', 'x-test']);
  assert.deepEqual(saved.postDataJSON().models.map(model => model.id), ['same']);
});

async function layerPage(t, mobile = false) {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);
  const model = { provider: 'sample', id: 'chat' };
  const models = { defaultModel: model, readOnly: false, providers: [{ id: model.provider, name: 'Sample',
    connected: true, supports: ['apikey'], models: [{ id: model.id, name: 'Chat', enabled: true, levels: [] }] }] };
  const picture = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1440"><rect width="960" height="1440"/></svg>' };
  const chat = { model, thinking: 'auto', busy: false, paging: { ids: ['q1'] }, messages: [
    { role: 'user', text: 'Picture', attachments: [{ name: 'sent.svg', type: picture.contentType, token: 'file', size: 120 }] },
    { role: 'assistant', text: '![reply](https://example.invalid/reply.svg)' },
  ] };
  const responses = { ...data, models, chat, templates: [] };
  await page.route('https://example.invalid/**', route => route.fulfill(picture));
  await page.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    return route.fulfill(key === 'preview' ? picture : { json: responses[key] ?? {} });
  });
  await page.goto(base);
  await message(page).waitFor();
  return page;
}

async function dropFile(target) {
  return target.evaluate(node => {
    const files = new DataTransfer();
    files.items.add(new File(['example'], 'drop.txt', { type: 'text/plain' }));
    const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

async function edgeSwipe(target, from = 16, to = 140) {
  await target.evaluate((node, [from, to]) => {
    for (const [type, clientX] of [['touchstart', from], ['touchend', to]]) {
      const touch = new Touch({ target: node, identifier: 1, clientX, clientY: 300 });
      node.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchstart' ? [touch] : [], changedTouches: [touch] }));
    }
  }, [from, to]);
}

test('template suggestions keep the centered editor in place through loading, failure and filtering', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const page = await layerPage(t, true);
  const editor = message(page);
  const create = button(page, i18n.templates.create);
  const pending = Promise.withResolvers();
  await page.route('**/api/templates*', route => pending.promise.then(() => route.fulfill(failed)), { times: 1 });
  await page.evaluate(() => document.fonts.ready);
  const initial = await editor.boundingBox();
  await editor.fill('/');
  await create.waitFor();
  assert.deepEqual(await editor.boundingBox(), initial);
  pending.resolve();
  await page.getByText(i18n.templates.loadFailed).waitFor();
  assert.deepEqual(await editor.boundingBox(), initial);
  await editor.fill('');
  await page.route('**/api/templates*', route => route.fulfill({ json: Array.from({ length: 8 }, (_, i) => ({ name: `tpl${i}` })) }));
  const last = page.getByRole('button').filter({ hasText: '/tpl7' });
  const side = () => create.evaluate(el => el.closest('[data-side]')?.dataset.side);
  for (const [width, height] of [[390, 440], [393, 706], [1280, 706]]) {
    await page.setViewportSize({ width, height });
    await editor.fill('');
    const before = await editor.boundingBox();
    await editor.fill('/');
    await last.waitFor();
    await create.tap({ trial: true });
    const placement = await side();
    assert.ok(placement === 'top' || placement === 'bottom');
    assert.deepEqual(await editor.boundingBox(), before);
    await editor.fill('/none');
    await create.waitFor({ state: 'hidden' });
    assert.deepEqual(await editor.boundingBox(), before);
    await editor.fill('/tpl7');
    await last.tap({ trial: true });
    assert.equal(await side(), placement);
    assert.deepEqual(await editor.boundingBox(), before);
    await last.tap();
    assert.equal(await editor.inputValue(), '/tpl7 ');
    assert.ok(await editor.evaluate(el => document.activeElement === el));
    assert.deepEqual(await editor.boundingBox(), before);
  }
});

test('chat overlays escape the message mask and prevent background drop and focus', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const page = await layerPage(t);
  const { ui, templates, markdown } = i18n;
  const modal = dialog(page);
  await message(page).fill('/');
  await button(page, templates.create).click();
  await modal.getByLabel(templates.name, { exact: true }).fill('sample');
  assert.ok(await dropFile(modal));
  assert.ok(await modal.evaluate(node => node.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  assert.equal(await textAttachment(page).count(), 0);
  await sidebar(page).getByText('Plan', { exact: true }).click();
  await page.getByRole('button', { name: new RegExp(markdown.loadImage) }).click();
  for (const name of ['sent.svg', 'reply']) {
    const trigger = button(page, ui.zoom(name));
    await trigger.click();
    const close = button(modal, ui.closeImage);
    await close.waitFor();
    assert.ok(await dropFile(modal.locator('img')));
    assert.ok(await modal.evaluate(node => node.contains(document.activeElement)));
    for (const width of [1280, 861, 860, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await close.click({ trial: true });
      assert.ok(await modal.evaluate(node => [[8, 8], [innerWidth - 8, innerHeight - 8]].every(([x, y]) =>
        node.contains(document.elementFromPoint(x, y)))));
    }
    await modal.locator('img').click();
    await close.click();
    await modal.waitFor({ state: 'detached' });
    await trigger.and(page.locator(':focus')).waitFor();
    assert.equal(await textAttachment(page).count(), 0);
  }
  await dropFile(message(page));
  await textAttachment(page).waitFor();
});

test('sidebar gestures, transient menus and session focus follow the active layer', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const page = await layerPage(t, true);
  const { ui, chat, templates } = i18n;
  await message(page).fill('/');
  await button(page, templates.create).tap();
  await edgeSwipe(dialog(page));
  await button(dialog(page), ui.closeTitle(templates.create)).tap();
  await dialog(page).waitFor({ state: 'detached' });
  await button(page, ui.addAttachment).tap();
  const menu = page.getByRole('menu');
  await edgeSwipe(menu);
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await composer(page).getByLabel(ui.withMeta(chat.selectModel, 'Chat'), { exact: true }).tap();
  await page.getByRole('option', { name: 'Chat' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
  await edgeSwipe(composer(page));
  await sidebar(page).waitFor();
  await sessionSettings(page);
  await button(dialog(page), ui.closeTitle(chat.settings)).tap();
  const more = button(sidebar(page), ui.withMeta(chat.more, 'Plan'));
  await more.and(page.locator(':focus')).waitFor();
  await more.tap();
  await edgeSwipe(menu, 250, 90);
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await sidebar(page).waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 861, height: 720 });
  await conversationMenu(page, 'Plan');
  await menu.getByRole('menuitem', { name: chat.exportChat }).click();
  await menu.getByRole('menuitem', { name: chat.formats.pdf }).waitFor();
  await page.setViewportSize({ width: 860, height: 720 });
  await sidebar(page).waitFor({ state: 'hidden' });
  await page.locator('[role=menu]').waitFor({ state: 'detached' });
  await button(page, chat.expandSidebar).and(page.locator(':focus')).waitFor();
  await page.setViewportSize({ width: 861, height: 720 });
  await sidebar(page).waitFor();
  assert.equal(await menu.count(), 0);
});

test('page recovery shields independently mounted overlays and restores focus', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const page = await layerPage(t);
  await button(page, i18n.search.global).click();
  const field = dialog(page).getByRole('searchbox');
  await field.fill('Plan');
  async function restore(key) {
    const pending = Promise.withResolvers();
    await page.route('**/api/me', async route => { await pending.promise; await route.fallback(); }, { times: 1 });
    const request = page.waitForRequest('**/api/me');
    await page.evaluate(() => {
      for (const type of ['pagehide', 'pageshow']) window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
    });
    try {
      await request;
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => !document.activeElement.closest('[role=dialog], main')));
      await page.keyboard.press(key);
    } finally { pending.resolve(); }
    await page.waitForFunction(() => !document.querySelector('main').inert);
  }
  await restore('Escape');
  await field.and(page.locator(':focus')).waitFor();
  assert.equal(await field.inputValue(), 'Plan');
  await button(dialog(page), i18n.ui.closeTitle(i18n.search.global)).click();
  await restore('Control+k');
  assert.equal(await dialog(page).count(), 0);
  await page.keyboard.press('Control+k');
  await field.waitFor();
});

test('global settings retain drafts, wait for confirmation and keep saved switches on preview failure', {
  skip: !process.env.CHROMIUM_PATH, timeout: 45000,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage({ colorScheme: 'dark', viewport: { width: 1280, height: 820 } });
  page.setDefaultTimeout(10000);
  const { mcp, skills, chat, ui } = i18n;
  const server = { name: 'sample', transport: 'http', enabled: true, exposure: 'direct' };
  const list = servers => ({ json: { servers, errors: [], connections: [] } });
  const resource = { path: '/sample/SKILL.md', enabled: true, scope: 'user' };
  const preview = Promise.withResolvers();
  let previewFails = false, writes = 0;
  let next;
  function holdWrite() {
    const gate = Promise.withResolvers();
    next = gate.promise;
    t.after(() => gate.resolve(failed));
    return gate.resolve;
  }
  await page.route('**/api/**', async route => {
    const request = route.request();
    const key = new URL(request.url()).pathname.slice(5);
    if (request.method() === 'POST' && ['mcp', 'skills', 'extensions'].includes(key)) {
      writes++;
      const held = next;
      next = undefined;
      return route.fulfill(held ? await held : failed);
    }
    if (key === 'mcp') return route.fulfill(list([]));
    if (key === 'skills' && previewFails) { await preview.promise; return route.fulfill(failed); }
    if (key === 'skills' || key === 'extensions') return route.fulfill({ json: { [key]: [], catalog: [resource], diagnostics: [] } });
    return route.fulfill({ json: data[key] ?? {} });
  });
  await page.goto(base);
  await settings(page, mcp.title);
  const modal = dialog(page), confirm = page.getByRole('alertdialog');
  const action = label => button(modal, label);
  const back = () => action(ui.back).click();
  await action(mcp.add).click();
  const name = page.getByLabel(mcp.name, { exact: true });
  await name.fill(server.name);
  await page.getByRole('radio', { name: 'HTTP' }).click();
  const address = page.getByLabel(mcp.url);
  await address.fill('https://example.invalid');
  for (const leave of [() => category(page, i18n.settings.user), () => action(chat.cancel).click(),
    () => action(ui.closeTitle(chat.systemSettings)).click(), async () => {
      await page.setViewportSize({ width: 860, height: 780 });
      await back();
    }]) {
    await leave();
    await button(confirm, chat.cancel).click();
    assert.equal(await name.inputValue(), server.name);
  }
  const reject = holdWrite();
  const save = action(i18n.prompts.save);
  await save.click();
  await back();
  await page.keyboard.press('Escape');
  await action(ui.closeTitle(chat.systemSettings)).click();
  assert.equal(await save.getAttribute('aria-busy'), 'true');
  assert.ok(!await address.isEditable());
  assert.equal(await confirm.count(), 0);
  reject(failed);
  await modal.getByText(mcp.failed).waitFor();
  assert.equal(await address.inputValue(), 'https://example.invalid');
  const accept = holdWrite();
  await save.click();
  accept(list([server]));
  await modal.getByText(mcp.saved).waitFor();
  const toggle = modal.getByRole('switch');
  const toggleWrite = holdWrite();
  const bounds = await toggle.boundingBox();
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-busy'), 'true');
  assert.deepEqual(await toggle.boundingBox(), bounds);
  assert.equal(await action(mcp.refresh).getAttribute('aria-busy'), null);
  toggleWrite(list([{ ...server, enabled: false }]));
  await page.locator('[role=switch][aria-checked=false]').waitFor();
  await page.setViewportSize({ width: 861, height: 780 });
  const select = modal.getByRole('combobox');
  await select.click();
  const exposureWrite = holdWrite();
  await page.getByRole('option', { name: mcp.modes.hidden }).click();
  assert.equal(await select.getAttribute('aria-busy'), 'true');
  assert.equal(await action(mcp.refresh).getAttribute('aria-busy'), null);
  exposureWrite(list([{ ...server, exposure: 'hidden' }]));
  await action(chat.delete).click();
  const remove = button(confirm, chat.delete);
  const removal = holdWrite();
  await remove.click();
  await page.keyboard.press('Escape');
  assert.equal(await remove.getAttribute('aria-busy'), 'true');
  removal(failed);
  await confirm.getByText(mcp.failed).waitFor();
  assert.equal(await page.getByText(mcp.failed).count(), 1);
  const retry = holdWrite();
  await remove.click();
  retry(list([]));
  await confirm.waitFor({ state: 'detached' });
  await modal.getByText(mcp.empty).waitFor();
  await category(page, i18n.workspace.extensions);
  const ext = holdWrite();
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-busy'), 'true');
  assert.equal(await action(i18n.workspace.reload).getAttribute('aria-busy'), null);
  await category(page, mcp.title);
  assert.equal(await toggle.getAttribute('aria-busy'), 'true');
  ext(failed);
  await modal.getByText(i18n.extensions.saveFailed).waitFor();
  await page.getByRole('radio', { name: skills.title }).click();
  await toggle.waitFor();
  const update = holdWrite();
  await toggle.click();
  previewFails = true;
  resource.enabled = false;
  update({ json: [resource] });
  try {
    await modal.getByText(skills.updatingPreview).waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    assert.equal(await toggle.getAttribute('aria-busy'), null);
    assert.equal(await action(i18n.workspace.reload).getAttribute('aria-busy'), null);
  } finally { preview.resolve(); }
  await modal.getByText(skills.previewFailed).waitFor();
  assert.equal(await modal.getByText(skills.saveFailed).count(), 0);
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  previewFails = false;
  await action(i18n.workspace.reload).click();
  await modal.getByText(skills.previewFailed).waitFor({ state: 'detached' });
  assert.equal(writes, 8);
});

test('a rejected provider key returns to editing; late image work cannot undo removal or accept conflicting writes', {
  skip: !process.env.CHROMIUM_PATH, timeout: 35000,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const { settings: s, providers: p, login: l, ui } = i18n;
  const modal = dialog(page);
  const action = label => button(modal, label);
  const image = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32"/></svg>');
  const pick = () => modal.locator('input[type=file]').setInputFiles({ name: 'test.svg', mimeType: 'image/svg+xml', buffer: image });
  const upload = Promise.withResolvers();
  const avatarWrites = [];
  let attempts = 0;
  const models = { ...catalog, providers: [{ ...catalog.providers[0], supports: ['apikey'] }] };
  await page.route('**/api/**', async route => {
    const request = route.request();
    const key = new URL(request.url()).pathname.slice(5);
    if (key === 'avatar') {
      if (request.method() === 'GET') return route.fulfill({ contentType: 'image/svg+xml', body: image });
      const remove = request.postDataJSON().avatar === null;
      avatarWrites.push(remove ? 'remove' : 'upload');
      if (!remove) await upload.promise;
      return route.fulfill({ json: { avatar: remove ? null : 'next' } });
    }
    if (key === 'provider-login') {
      attempts++;
      return route.fulfill({ body: attempts < 3 ? '{"type":"error","code":"LOGIN_FAILED"}\n' : '{"type":"end"}\n' });
    }
    if (key === 'settings') return route.fulfill({ json: { ...data.settings, avatar: 'original' } });
    return route.fulfill({ json: key === 'models' ? models : data[key] ?? {} });
  });
  await page.goto(base);
  await settings(page);
  const remove = action(s.removeAvatar);
  await Promise.all([page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/api/avatar')), pick()]);
  try {
    assert.equal(await action(s.changeAvatar).getAttribute('aria-busy'), 'true');
    assert.ok(await remove.isDisabled());
    await category(page, s.models);
    await category(page, s.user);
    assert.ok(await remove.isDisabled());
  } finally { upload.resolve(); }
  await remove.click();
  await button(page.getByRole('alertdialog'), s.removeAvatar).click();
  await remove.waitFor({ state: 'detached' });
  assert.deepEqual(avatarWrites, ['upload', 'remove']);
  await category(page, s.models);
  await modal.getByText('Anthropic', { exact: true }).click();
  await action(p.keyLogin).click();
  const key = modal.getByPlaceholder(p.apiKey, { exact: true });
  await key.fill('fixture');
  for (const retry of ['typing', 'paste']) {
    await action(p.connect).click();
    await modal.getByText(l.credentialsFailed).waitFor();
    assert.equal(await key.inputValue(), '');
    if (retry === 'typing') await key.pressSequentially('test');
    else await key.fill('test');
    assert.equal(await key.inputValue(), 'test');
    assert.ok(await action(p.connect).isEnabled());
    assert.equal(attempts, retry === 'typing' ? 1 : 2);
  }
  await action(p.connect).click();
  await action(p.keyLogin).waitFor();
  assert.equal(attempts, 3);
  await action(ui.back).click();
  await modal.locator('[data-setting-key=custom]').click();
  await pick();
  const clear = action(ui.remove(p.logo));
  await clear.waitFor();
  await page.evaluate(() => {
    const decode = Image.prototype.decode;
    const gate = Promise.withResolvers();
    window.releaseDecode = gate.resolve;
    Image.prototype.decode = async function () { await decode.call(this); await gate.promise; };
  });
  await pick();
  assert.ok(await action(i18n.prompts.save).isDisabled());
  await clear.click();
  await page.evaluate(async () => {
    window.releaseDecode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.equal(await clear.count(), 0);
  assert.ok(await action(i18n.prompts.save).isEnabled());
  await action(ui.back).click();
  await modal.locator('[data-setting-key=custom]').waitFor();
  assert.equal(await page.getByRole('alertdialog').count(), 0);
});

// Observe actual frames of the outgoing document while Chromium is waiting for
// response headers. Locator queries during navigation can wait for the new page.
async function outgoingFrame(page, url, act) {
  const next = Promise.withResolvers();
  await page.exposeFunction('reportHandoff', next.resolve);
  await page.evaluate(() => {
    navigation.addEventListener('navigate', () => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const form = document.querySelector('form');
        window.reportHandoff({
          locked: !!document.querySelector('main')?.inert,
          busy: form?.querySelector('[type=submit]')?.ariaBusy === 'true',
          sealed: !!form && [...form.querySelectorAll('input')].every(input =>
            input.type === 'password' && input.readOnly && !input.value && /^•+$/.test(input.placeholder)),
          privateContent: !!document.querySelector('main, #overlays'),
          status: !!document.querySelector('[role=status]'),
        });
      }));
    }, { once: true });
  });
  const gate = Promise.withResolvers();
  await page.route(url, async route => { await gate.promise; await route.continue().catch(() => {}); }, { times: 1 });
  const request = page.waitForRequest(url);
  try {
    await act();
    await request;
    return await next.promise;
  } finally { gate.resolve(); }
}

test('access handoff keeps credentials sealed, handles rejection, and rechecks without replaying setup', {
  skip: !process.env.CHROMIUM_PATH, timeout: 50000,
}, async t => {
  const { browser, base } = await lightSite(t);
  const { access, ui } = i18n;
  for (const mode of ['login', 'setup', 'changed', 'unknown', 'cancelled', 'restore']) {
    const page = await browser.newPage({ viewport: { width: mode === 'setup' ? 390 : 1280, height: 800 } });
    page.setDefaultTimeout(12000);
    const setup = ['setup', 'changed', 'unknown'].includes(mode);
    let loggedIn = false, posts = 0, failCheck = mode === 'unknown';
    const gate = Promise.withResolvers();
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice(5);
      if (path === 'me') {
        if (loggedIn && failCheck) { failCheck = false; return route.abort(); }
        return route.fulfill({ json: loggedIn ? data.me : { authenticated: false, setupRequired: setup, csrfToken: 'guest' } });
      }
      if (path === 'login' || path === 'setup') {
        posts++;
        if (mode === 'login' && posts === 1) return route.fulfill({ status: 401, json: { code: 'INVALID_PASSWORD' } });
        await gate.promise;
        loggedIn = true;
        if (mode === 'changed') return route.fulfill({ status: 409, json: { code: 'STATE_CHANGED' } });
      }
      return route.fulfill({ json: data[path] ?? { ok: true } });
    });
    await page.goto(base + 'login');
    const password = page.locator('#access-password');
    await password.fill('temporary-test-password');
    const submit = button(page, setup ? access.initialize : access.login);
    if (setup) {
      await page.locator('#access-code').fill('test-code');
      await page.locator('#access-confirm').fill('temporary-test-password');
    }
    if (mode === 'login') {
      await submit.click();
      await page.getByText(access.invalidPassword).waitFor();
      assert.ok(await password.isEditable());
      await button(page, ui.showPassword).click();
    }
    if (mode === 'restore') {
      loggedIn = true;
      const frame = await outgoingFrame(page, base, () => page.evaluate(() => {
        for (const type of ['pagehide', 'pageshow']) dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
      }));
      assert.ok(frame.locked && frame.status);
    } else {
      await submit.click();
      assert.equal(await submit.getAttribute('aria-busy'), 'true');
      assert.ok(await button(page, ui.showPassword).first().isDisabled());
      assert.equal(await password.getAttribute('type'), 'password');
      if (mode === 'cancelled') {
        await page.clock.install();
        await page.route(base, route => route.abort('aborted'), { times: 1 });
        const cancelled = page.waitForEvent('requestfailed', request => request.url() === base);
        gate.resolve();
        await cancelled;
        await page.clock.fastForward(16000);
        await page.getByText(access.notOpened).waitFor();
        await button(page, access.retry).click();
      } else if (mode === 'unknown') {
        gate.resolve();
        await page.getByText(access.unconfirmed).waitFor();
        assert.equal(await password.count(), 0);
        await button(page, access.retry).click();
      } else {
        const frame = await outgoingFrame(page, mode === 'changed' ? base + 'login' : base, () => gate.resolve());
        assert.ok(frame.busy && frame.sealed, `${mode}: ${JSON.stringify(frame)}`);
      }
    }
    await page.waitForURL(base, { waitUntil: 'commit' });
    assert.equal(posts, mode === 'restore' ? 0 : mode === 'login' ? 2 : 1);
    await page.close();
  }
});

test('sign out replaces all private content with an accessible transition until login takes over', {
  skip: !process.env.CHROMIUM_PATH, timeout: 30000,
}, async t => {
  const { browser, base } = await lightSite(t);
  const page = await browser.newPage();
  let guest = false;
  await page.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname.slice(5);
    if (key === 'logout') guest = true;
    return route.fulfill({ json: key === 'me' && guest ? { authenticated: false, csrfToken: 'guest' } : data[key] ?? {} });
  });
  await page.goto(base);
  await settings(page, i18n.security.title);
  await button(dialog(page), i18n.security.logout).click();
  const frame = await outgoingFrame(page, base + 'login', () =>
    button(page.getByRole('alertdialog'), i18n.security.logout).click({ noWaitAfter: true }));
  assert.ok(!frame.privateContent && frame.status, JSON.stringify(frame));
  await page.locator('#access-password').waitFor();
});

// Run alongside the other browser journeys, not in a second concurrent suite
// building the same Vite entry. This one also exercises the real HTTP service.
test('two devices: recover a live tool, filter background details, stop remotely and resume after closing the sender', {
  skip: !process.env.CHROMIUM_PATH, timeout: 90000,
}, async t => {
  const { verifyLiveSession } = await import('./live-session.js');
  await verifyLiveSession(t);
});
