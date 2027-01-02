import assert from 'node:assert/strict';
import test from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';
import {
  failed, catalog, chats, data, button, dialog, composer, message, sidebar, loading, directory,
  category, textAttachment, showSidebar, conversationMenu, sessionSettings, settings, lightSite,
  dismissNotice,
} from './site.js';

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
    await dismissNotice(page);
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
  await dismissNotice(page);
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
