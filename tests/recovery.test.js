import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { createAssets, createUiSnapshot, readAsset } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

// Only browser-specific privacy and data-loss boundaries. Each case owns its
// context and routes. The static site never has access to a real user database.
const skip = !process.env.CHROMIUM_PATH;
const button = (root, name) => root.getByRole('button', { name, exact: true });
const { access, chat, security } = i18n;
const model = { provider: 'sample', id: 'chat' };
const data = {
  me: { authenticated: true, expiresInMs: 600000, csrfToken: 'test' },
  settings: { profile: { displayName: 'User' }, appearance: { theme: 'light', greeting: true, thinking: 'expanded', tools: 'expanded' } },
  chats: { workspace: '/workspace', projectTrusted: false, name: 'Office', chats: [] },
  models: { readOnly: false, defaultModel: model, providers: [{ id: model.provider, name: 'Sample',
    connected: true, supports: ['apikey'], models: [{ id: model.id, name: 'Chat', enabled: true, levels: [] }] }] },
};
let browser, server, base;
after(async () => {
  try { await browser?.close(); } finally { server?.close(); }
});

async function open(t, handle, path = '') {
  if (!browser) {
    const { chromium } = createRequire(import.meta.url)('playwright-core');
    const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
    const snapshot = createUiSnapshot();
    for (const entry of ['app', 'access']) await readAsset(`/interface/${entry}.js`, snapshot);
    const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
      highlight: new URL('highlight.min.js', vendor) }, snapshot);
    server = createServer((req, res) => serve(req.url, res, req.headers['sec-fetch-dest'] === 'document'));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}/interface/`;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  }
  const page = await browser.newPage();
  t.after(() => page.context().close());
  page.setDefaultTimeout(8000);
  await page.route('**/api/**', async route => {
    const req = route.request(), url = new URL(req.url()), key = url.pathname.slice(5);
    const response = await handle(key, req, url);
    await route.fulfill(response ?? { json: data[key] ?? {} });
  });
  await page.goto(base + path);
  return page;
}

// Hold the next document so the outgoing page cannot hide a privacy leak by
// navigating faster than the assertion. Observe what remains after a paint.
async function outgoingFrame(page, url, act) {
  const next = Promise.withResolvers();
  const report = url === base ? 'reportLogin' : 'reportLogout';
  await page.exposeFunction(report, next.resolve);
  await page.evaluate(report => {
    navigation.addEventListener('navigate', () => requestAnimationFrame(() => requestAnimationFrame(() => {
      const fields = [...document.querySelectorAll('form input')];
      window[report]({
        sealed: fields.every(input => !input.value && (input.readOnly || input.disabled) && input.type === 'password'),
        privateContent: !!document.querySelector('main, #overlays') || document.body.innerText.includes('Private title'),
      });
    })), { once: true });
  }, report);
  const gate = Promise.withResolvers();
  await page.route(url, async route => { await gate.promise; await route.continue(); }, { times: 1 });
  try {
    await Promise.all([page.waitForRequest(url), act()]);
    return await next.promise;
  } finally { gate.resolve(); }
}

test('an accepted setup clears credentials and never replays them when identity confirmation fails', { skip, timeout: 50000 }, async t => {
  let posts = 0, failed = false;
  const page = await open(t, key => {
    if (key === 'setup') { posts++; return { json: { ok: true } }; }
    if (key === 'me' && !posts) return { json: { authenticated: false, setupRequired: true, csrfToken: 'guest' } };
    if (key === 'me' && !failed) { failed = true; return { status: 500, json: { code: 'SERVER_ERROR' } }; }
  }, 'login');
  await page.locator('#access-code').fill('test-code');
  for (const id of ['password', 'confirm']) await page.locator(`#access-${id}`).fill('temporary-test-password');
  await button(page, access.initialize).click();
  const retry = button(page, access.retry);
  await retry.waitFor();
  assert.equal(await page.locator('#access-password, #access-confirm, #access-code').count(), 0);
  await retry.click();
  await page.waitForURL(base, { waitUntil: 'commit' });
  assert.equal(posts, 1);
});

test('login seals submitted credentials and logout removes private content before navigation', { skip, timeout: 30000 }, async t => {
  const accepted = Promise.withResolvers();
  let guest = true;
  const page = await open(t, async key => {
    if (key === 'me' && guest) return { json: { authenticated: false, setupRequired: false, csrfToken: 'guest' } };
    if (key === 'login') { await accepted.promise; guest = false; return { json: { ok: true } }; }
    if (key === 'chats') return { json: { ...data.chats, chats: [{ id: 'private', title: 'Private title', updatedAt: 0 }] } };
    if (key === 'logout') { guest = true; return { json: { ok: true } }; }
  }, 'login');
  const password = page.locator('#access-password');
  await password.fill('temporary-test-password');
  await button(page, i18n.ui.showPassword).click();
  await button(page, access.login).click();
  assert.equal(await password.getAttribute('type'), 'password');
  assert.ok((await outgoingFrame(page, base, () => accepted.resolve())).sealed);
  await page.waitForURL(base);
  await page.getByRole('complementary').getByText('Private title', { exact: true }).waitFor();
  await button(page, chat.systemSettings).click();
  const dialog = page.getByRole('dialog');
  await button(dialog.locator('nav'), security.title).click();
  await button(dialog, security.logout).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.waitFor();
  assert.equal(guest, false);
  const frame = await outgoingFrame(page, base + 'login', () => button(confirm, security.logout).click({ noWaitAfter: true }));
  assert.equal(frame.privateContent, false);
  await page.waitForURL(base + 'login');
  assert.ok(guest);
});

test('interrupted send checks its own receipt without replaying or overwriting a newer draft', { skip }, async t => {
  const sent = [], receipts = [], release = Promise.withResolvers();
  const page = await open(t, async (key, req, url) => {
    if (key === 'send' && req.method() === 'POST') {
      sent.push(req.postDataJSON());
      await release.promise;
      return { body: '{"type":"chat","id":"one"}\n' }; // No final event.
    }
    if (key === 'send') {
      receipts.push(url.searchParams.get('key'));
      return { json: { status: 'unknown' } };
    }
    if (key === 'chat') return { json: { model, busy: false, paging: { ids: ['q'] }, messages: [
      { role: 'user', text: 'same text' }, { role: 'assistant', text: 'earlier reply' },
    ] } };
  });
  const draft = page.getByRole('textbox', { name: chat.message, exact: true });
  await draft.fill('same text');
  await Promise.all([page.waitForRequest('**/api/send'), button(page, chat.send).click()]);
  await draft.fill('new draft');
  release.resolve();
  await page.getByText('earlier reply', { exact: true }).waitFor();
  assert.equal(await draft.inputValue(), 'new draft');
  const swap = button(page, chat.switchDraft);
  await swap.click();
  assert.equal(await draft.inputValue(), 'same text');
  await swap.click();
  assert.equal(await draft.inputValue(), 'new draft');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].key && receipts.length && receipts.every(key => key === sent[0].key));
});
