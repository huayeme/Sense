import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { browser, launch } from './access.js';
import { setupModel } from './model.js';
import { i18n } from '../source/interface/i18n/index.ts';

const { chat, settings: s, prompts, providers, custom } = i18n;
const button = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = page => page.getByRole('dialog');
const category = (page, name) => button(dialog(page).locator('nav'), name).click();
const close = page => button(dialog(page), i18n.ui.closeTitle(chat.systemSettings)).click();
const choice = (page, label, name) => dialog(page).getByRole('radiogroup', { name: label }).getByRole('radio', { name });
async function settings(page, name) {
  const sidebar = page.getByRole('complementary');
  const expand = button(page, chat.expandSidebar);
  await sidebar.or(expand).first().waitFor();
  if (!await sidebar.isVisible()) await expand.click();
  await button(sidebar, chat.systemSettings).click();
  await category(page, name);
}
async function write(page, path, click) {
  const [response] = await Promise.all([page.waitForResponse(res => res.url().includes('/api/' + path)
    && res.request().method() === 'POST'), click()]);
  assert.equal(response.status(), 200);
  if (path === 'provider-catalog') return response.json();
}

test('system preferences, prompt and model defaults persist across isolated browsers; provider actions preserve configuration', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const engine = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => engine.close());
  const { root, cwd, requests } = await setupModel(t);
  const { base, code } = await launch(t, { defaultWorkspace: cwd, dataDir: root });
  const password = randomUUID(), errors = [];
  async function open(width, setup) {
    const client = browser(base);
    await client.state();
    assert.ok((await client.request(setup ? '/api/setup' : '/api/login', setup ? { password, code } : { password })).ok);
    await client.state();
    const page = await engine.newPage({ viewport: { width, height: 820 }, hasTouch: !setup });
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    const [name, value] = client.cookie.split('=');
    await page.context().addCookies([{ name, value, url: base }]);
    await page.addInitScript(() => localStorage.setItem('sense.reading.tools', 'collapsed'));
    await page.goto(base + '/interface/');
    await page.getByRole('textbox', { name: chat.message, exact: true }).waitFor();
    return { page, request: client.request };
  }
  const { page, request } = await open(1280, true);
  const { page: mobile } = await open(390, false);
  const modal = dialog(page);
  await settings(page, s.appearance);
  assert.ok(await choice(page, s.toolDetails, s.expanded).isChecked());
  await page.route('**/api/settings', route => route.fulfill({ status: 500, json: { code: 'INTERNAL' } }), { times: 1 });
  await choice(page, s.toolDetails, s.off).click();
  await page.getByText(s.saveFailed).first().waitFor();
  assert.ok(await choice(page, s.toolDetails, s.expanded).isChecked());
  await write(page, 'settings', () => choice(page, s.toolDetails, s.off).click());
  await write(page, 'settings', () => choice(page, s.showThinking, s.collapsed).click());
  await write(page, 'settings', () => modal.getByRole('switch', { name: s.greeting }).click());
  await category(page, s.general);
  const model = modal.locator('[data-setting-key=defaultModel]');
  await model.getByText(/local/).click();
  const modelWrite = Promise.withResolvers();
  await page.route('**/api/default-model', async route => { await modelWrite.promise; await route.continue(); }, { times: 1 });
  await write(page, 'default-model', async () => {
    try {
      await page.getByRole('option', { name: 'alt/model' }).click();
      await model.locator('[aria-busy=true]').waitFor();
      const thinking = modal.getByRole('combobox', { name: s.defaultThinking });
      assert.ok(await thinking.isDisabled());
      assert.equal(await thinking.getAttribute('aria-busy'), null);
      await category(page, s.user);
      await close(page);
      assert.ok(await model.isVisible());
    } finally { modelWrite.resolve(); }
  });
  await model.getByText(/alt\/model/).waitFor();
  await modal.getByRole('combobox', { name: s.defaultThinking }).click();
  await write(page, 'default-thinking', () => page.getByRole('option', { name: chat.high, exact: true }).click());
  await modal.locator('[data-setting-key=systemPrompt]').click();
  const toggle = modal.getByRole('switch', { name: prompts.enable(prompts.system) });
  if (!await toggle.isChecked()) await toggle.click();
  const prompt = 'test-system-instruction';
  await modal.getByRole('textbox', { name: prompts.system }).fill(prompt);
  await write(page, 'prompt', () => button(modal, prompts.save).click());
  await model.waitFor();
  await close(page);
  await mobile.reload();
  const input = mobile.getByRole('textbox', { name: chat.message, exact: true });
  await input.waitFor();
  assert.equal(await mobile.getByRole('heading', { name: chat.greeting }).count(), 0);
  await settings(mobile, s.appearance);
  assert.ok(await choice(mobile, s.toolDetails, s.off).isChecked());
  assert.ok(await choice(mobile, s.showThinking, s.collapsed).isChecked());
  await button(dialog(mobile), i18n.ui.back).click();
  const search = dialog(mobile).locator('nav').getByRole('searchbox');
  await search.fill(s.defaultProvider);
  await search.press('Enter');
  await dialog(mobile).locator('[data-setting-key=defaultModel] :focus').waitFor();
  await dialog(mobile).getByRole('combobox', { name: s.defaultModel }).getByText(/alt\/model/).first().waitFor();
  if (await mobile.getByRole('listbox').isVisible()) await mobile.keyboard.press('Escape');
  await close(mobile);
  await mobile.keyboard.press('Escape');
  await input.fill('test defaults');
  await button(mobile, chat.send).click();
  await button(mobile.locator('[data-message=reply]'), chat.copyReply).waitFor();
  assert.equal(requests.at(-1)?.model, 'alt/model');
  assert.equal(requests.at(-1).reasoning_effort, 'high');
  assert.ok(JSON.stringify(requests.at(-1).messages).includes(prompt));
  await button(page, i18n.search.global).click();
  await modal.getByRole('searchbox').fill(prompts.system);
  await modal.getByText(prompts.system, { exact: true }).click();
  assert.equal(await modal.getByRole('textbox', { name: prompts.system }).inputValue(), prompt);
  await toggle.click();
  await write(page, 'prompt', () => button(modal, prompts.save).click());
  await model.waitFor();
  assert.equal((await (await request('/api/prompt?scope=system')).json()).enabled, false);
  await close(page);

  const provider = { op: 'save', name: 'Test custom', protocol: 'openai-completions', baseUrl: 'http://localhost:1234/v1',
    key: 'fixture', models: [{ id: 'test', contextWindow: 8192, maxTokens: 1024, thinking: false, image: true }] };
  assert.ok((await request('/api/provider-catalog', provider)).ok);
  await page.reload();
  await settings(page, s.models);
  await modal.getByText(provider.name, { exact: true }).click();
  const name = modal.getByRole('textbox', { name: custom.providerName });
  await name.fill('unsaved draft');
  assert.ok(await button(modal, providers.deleteKey).isDisabled());
  assert.ok(await button(modal, custom.deleteProvider).isDisabled());
  await name.fill(provider.name);
  const confirm = page.getByRole('alertdialog');
  async function change(label) {
    await button(modal, label).click();
    const prompt = label === providers.enableLocal ? page.getByRole('dialog', { name: providers.enableLocalTitle(provider.name) }) : confirm;
    const result = await write(page, 'provider-catalog', () => button(prompt, label).click());
    await prompt.waitFor({ state: 'hidden' });
    return result.providers.find(entry => entry.custom);
  }
  await page.route('**/api/provider-catalog', route => route.fulfill({ status: 500, json: { code: 'INTERNAL' } }), { times: 1 });
  await button(modal, providers.deleteKey).click();
  await button(confirm, providers.deleteKey).click();
  await confirm.getByText(providers.removeFailed).waitFor();
  await button(confirm, chat.cancel).click();
  assert.equal((await change(providers.deleteKey)).hasKey, false);
  assert.equal((await change(providers.enableLocal)).connection, 'local');
  assert.equal((await change(providers.removal(provider.name, 'local', '').action)).models[0].id, 'test');
  await button(modal, custom.deleteProvider).click();
  await button(confirm, chat.cancel).click();
  assert.equal(await change(custom.deleteProvider), undefined);
  await modal.getByPlaceholder(providers.searchCatalog).fill('fixture');
  await modal.getByText('fixture', { exact: true }).click();
  await button(modal, custom.list).click();
  await button(modal, providers.addModel).click();
  await modal.getByLabel(i18n.models.id, { exact: true }).fill('new/model');
  await write(page, 'provider-catalog', () => button(modal, prompts.save).click());
  await modal.getByRole('article', { name: 'new/model' }).waitFor();
  assert.deepEqual(errors, []);
});
