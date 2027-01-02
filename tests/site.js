import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after } from 'node:test';
import { createAssets, createUiSnapshot, readAsset } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

export const failed = { status: 500, json: { code: 'INTERNAL' } };
export const catalog = { providers: [
  { id: 'anthropic', name: 'Anthropic', supports: ['oauth'], connected: false, models: [] },
  { id: 'amazon-bedrock', name: 'Amazon Bedrock', supports: ['apikey'], connected: false, models: [] },
], defaultModel: null, readOnly: false };
export const chats = { workspace: '/workspace', projectTrusted: false, name: 'Office', chats: [{ title: 'Plan', id: 'one', updatedAt: 0 }] };
export const data = {
  advanced: { budgets: {}, suggested: { minimal: 1024, low: 2048, medium: 8192, high: 16384 }, transport: 'auto',
    cacheWarming: 'idle', retryEnabled: true, maxRetries: 3, baseDelayMs: 2000, httpIdleTimeoutMs: 300000 },
  me: { authenticated: true, expiresInMs: 600000, csrfToken: 'test' },
  settings: { profile: { displayName: 'User' }, appearance: { theme: 'light', greeting: true, thinking: 'expanded', tools: 'expanded' } },
  models: catalog, chats, search: [], prompt: { enabled: true, body: 'original' },
};

export const button = (root, name) => root.getByRole('button', { name, exact: true });
export const dialog = page => page.getByRole('dialog');
export const composer = page => page.getByRole('group', { name: i18n.chat.message, exact: true });
export const message = page => composer(page).getByRole('textbox', { name: i18n.chat.message, exact: true });
export const sidebar = page => page.getByRole('complementary');
export const loading = root => root.getByRole('status', { name: i18n.chat.loading, exact: true });
export const directory = page => dialog(page).locator('nav');
export const category = (page, name) => button(directory(page), name).click();
export const textAttachment = page => composer(page).getByRole('group', { name: i18n.ui.attachment }).getByText(/\.txt$/);
export async function showSidebar(page) {
  const expand = button(page, i18n.chat.expandSidebar);
  await sidebar(page).or(expand).first().waitFor();
  if (!await sidebar(page).isVisible()) await expand.click();
}
export async function conversationMenu(page, title) {
  await showSidebar(page);
  const row = sidebar(page).getByText(title, { exact: true });
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) await row.hover();
  await button(sidebar(page), i18n.ui.withMeta(i18n.chat.more, title)).click();
}
export async function sessionSettings(page) {
  await conversationMenu(page, 'Plan');
  await page.getByRole('menuitem', { name: i18n.chat.settings }).click();
}
export async function settings(page, title) {
  await showSidebar(page);
  await button(sidebar(page), i18n.chat.systemSettings).click();
  if (title) await category(page, title);
}

// Each file is serial and has its own process. Share the engine and compiled files,
// never a context (cookies, storage, routes), HTTP listener or agent workspace.
export const snapshot = createUiSnapshot();
let engine;
after(async () => { await engine?.close(); });

export async function siteBrowser(t) {
  if (!engine) {
    const { chromium } = createRequire(import.meta.url)('playwright-core');
    // Cold compilation must not consume the page's interaction timeout.
    await readAsset('/interface/app.js', snapshot);
    engine = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  }
  t.after(() => Promise.all(engine.contexts().map(context => context.close())));
  return engine;
}

export async function lightSite(t, onSend) {
  const browser = await siteBrowser(t);
  const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
  const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
    highlight: new URL('highlight.min.js', vendor) }, snapshot);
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

export async function dismissNotice(page) {
  const region = page.getByRole('region', { name: i18n.app.name });
  const notice = region.getByRole('heading', { includeHidden: true }).first();
  await notice.waitFor();
  await page.mouse.click(1, 1);
  await notice.waitFor({ state: 'detached' });
}
