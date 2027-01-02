import assert from 'node:assert/strict';
import test from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';
import {
  failed, catalog, chats, data, button, dialog, composer, message, sidebar, loading, category, textAttachment,
  showSidebar, sessionSettings, settings, lightSite,
} from './site.js';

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

test('two devices: recover a live tool, filter background details, stop remotely and resume after closing the sender', {
  skip: !process.env.CHROMIUM_PATH, timeout: 90000,
}, async t => {
  const { verifyLiveSession } = await import('./live-session.js');
  await verifyLiveSession(t);
});
