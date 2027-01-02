import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { browser, launch } from './access.js';
import { setupModel } from './model.js';
import { i18n } from '../source/interface/i18n/index.ts';

const { settings: s, advanced: a, chat } = i18n;
const button = (root, name) => root.getByRole('button', { name, exact: true });

test('advanced settings: recovery, drafts, live writes and scoped reset across browser sizes', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const engine = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => engine.close());
  const { root, cwd } = await setupModel(t);
  const { base, code } = await launch(t, { defaultWorkspace: cwd, dataDir: root });
  const client = browser(base);
  await client.state();
  assert.ok((await client.request('/api/setup', { password: randomUUID(), code })).ok);
  await client.state();
  const url = '/api/advanced';
  assert.equal((await browser(base).request(url)).status, 401);
  assert.equal((await client.request(url, { key: 'reset', value: true }, { 'X-CSRF-Token': '' })).status, 403);
  assert.equal((await client.request(url, { key: 'retry', value: {} })).status, 400);
  const read = async () => (await client.request(url)).json();
  const errors = [];
  const [name, value] = client.cookie.split('=');
  const page = await engine.newPage({ viewport: { width: 1280, height: 880 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  await page.context().addCookies([{ name, value, url: base }]);
  await page.goto(base + '/interface/');
  const modal = page.getByRole('dialog');
  const toggle = name => modal.getByRole('switch', { name, exact: true });
  const input = name => modal.getByRole('textbox', { name, exact: true });
  const select = name => modal.getByRole('combobox', { name, exact: true });
  const reset = button(modal, a.reset);
  const confirm = page.getByRole('alertdialog');
  const failNext = () => page.route('**/api/advanced', route => route.fulfill({ status: 500, json: { code: 'SERVER_ERROR' } }), { times: 1 });
  async function open() {
    const sidebar = page.getByRole('complementary');
    await sidebar.or(button(page, chat.expandSidebar)).first().waitFor();
    if (!await sidebar.isVisible()) await button(page, chat.expandSidebar).click();
    await button(sidebar, chat.systemSettings).click();
    await button(modal.locator('nav'), s.advanced).click();
  }
  async function save(action) {
    const [response] = await Promise.all([page.waitForResponse(res => res.url().endsWith(url) && res.request().method() === 'POST'), action()]);
    assert.equal(response.status(), 200);
    await modal.locator('[data-setting-key=transport] [role=combobox]:enabled').waitFor();
  }
  async function choose(field, label) {
    await select(field).click();
    await page.getByRole('option', { name: label, exact: true }).click();
  }
  await failNext();
  await open();
  await modal.getByText(a.loadFailed).waitFor();
  await button(modal, chat.retry).click();
  await input(s.retryDelay).waitFor();
  assert.equal(await input(s.retryDelay).inputValue(), '2000');
  assert.ok(await input(s.retries).isDisabled());
  assert.ok(await input(chat.high).isDisabled());
  assert.equal(await select(s.warmup).textContent(), a.idle);
  assert.equal(await select(s.idleTimeout).textContent(), a.minutes(5));
  await save(() => toggle(a.customBudgets).click());
  await input(chat.high).fill('3333');
  await failNext();
  await input(chat.high).press('Enter');
  await modal.getByText(s.saveFailed).waitFor();
  assert.equal(await input(chat.high).inputValue(), '3333');
  assert.equal((await read()).budgets.high, 16384);
  await button(modal.locator('nav'), s.user).click();
  await button(confirm, chat.cancel).click();
  assert.equal(await input(chat.high).inputValue(), '3333');
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  await page.route('**/api/advanced', async route => { started.resolve(); await finish.promise; await route.continue(); }, { times: 1 });
  await save(async () => {
    try {
      await input(chat.high).press('Enter');
      await started.promise;
      await button(modal, i18n.ui.closeTitle(chat.systemSettings)).click();
      assert.ok(await reset.isDisabled());
      assert.equal(await input(chat.high).getAttribute('aria-busy'), 'true');
      await input(chat.low).fill('2222');
      await input(chat.low).press('Tab');
      assert.ok(await input(chat.medium).evaluate(node => document.activeElement === node));
      await input(chat.medium).fill('invalid');
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await input(chat.high).inputValue(), '3333');
    } finally { finish.resolve(); }
  });
  const budgets = (await read()).budgets;
  assert.equal(budgets.high, 3333);
  assert.equal(budgets.low, 2222);
  assert.equal(await input(chat.medium).inputValue(), 'invalid');
  await input(chat.medium).press('Escape');
  assert.equal(await input(chat.medium).inputValue(), '8192');
  await save(() => choose(s.transport, a.cached));
  await save(() => choose(s.warmup, s.off));
  await save(() => toggle(s.autoRetry).click());
  await input(s.retries).fill('4');
  await save(() => input(s.retries).blur());
  await choose(s.idleTimeout, a.custom);
  await input(a.customTimeout).fill('42000');
  await save(() => input(a.customTimeout).press('Enter'));
  const current = await read();
  assert.equal(current.httpIdleTimeoutMs, 42000);
  assert.equal(current.maxRetries, 4);
  assert.equal(current.cacheWarming, 'off');
  assert.equal(current.transport, 'websocket-cached');
  await page.reload();
  await open();
  assert.equal(await input(a.customTimeout).inputValue(), '42000');
  assert.equal(await select(s.transport).textContent(), a.cached);
  assert.equal(await modal.evaluate(node => node.scrollWidth - node.clientWidth), 0);
  await reset.click();
  await button(confirm, chat.cancel).click();
  assert.deepEqual(await read(), current);
  await reset.click();
  await failNext();
  await button(confirm, a.reset).click();
  await confirm.getByText(s.saveFailed).waitFor();
  await button(confirm, a.reset).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(await select(s.warmup).textContent(), a.idle);
  assert.equal(await select(s.idleTimeout).textContent(), a.minutes(5));
  assert.ok(!await toggle(a.customBudgets).isChecked());
  assert.deepEqual((await read()).budgets, {});
  assert.deepEqual(errors, []);
});
