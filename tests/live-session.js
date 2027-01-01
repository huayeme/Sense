import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { browser, launch } from './access.js';
import { setupModel } from './model.js';
import { i18n } from '../source/interface/i18n/index.ts';

const { chat } = i18n;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const input = page => page.getByRole('textbox', { name: chat.message, exact: true });
const reply = page => page.locator('[data-message=reply]').last();
const sidebar = page => page.getByRole('complementary');
async function showSidebar(page) {
  if (!await sidebar(page).isVisible()) await button(page, chat.expandSidebar).click();
}
async function select(page, title) {
  await showSidebar(page);
  await sidebar(page).getByText(title, { exact: true }).click();
}
async function send(page, text) {
  await input(page).fill(text);
  const [response] = await Promise.all([page.waitForResponse('**/api/send'), button(page, chat.send).click()]);
  assert.equal(response.status(), 202);
  return (await response.json()).id;
}

// Break only the live connection, not the model request, the session cookie,
// or the history endpoint. Observe traffic without reaching into app state.
function intercept() {
  const original = globalThis.fetch;
  let stream;
  window.network = { feeds: [], snapshots: [], changes: 0,
    cut(blockShort = true) { this.offline = true; this.blockShort = blockShort; stream.abort(); },
    reconnect() { this.offline = this.blockShort = false; dispatchEvent(new Event('online')); },
  };
  globalThis.fetch = async (url, init) => {
    const path = new URL(url, location.href);
    if (path.pathname === '/api/changes') {
      if (network.blockShort) throw new TypeError('Disconnected');
      network.changes++;
    }
    if (path.pathname === '/api/chat') {
      network.snapshots.push(path.search);
      if (network.pause) {
        network.pause = false;
        const response = await original(url, init);
        await new Promise(resolve => { network.release = resolve; });
        return response;
      }
    }
    if (path.pathname !== '/api/events') return original(url, init);
    if (network.offline) throw new TypeError('Disconnected');
    stream = new AbortController();
    const feed = { id: path.searchParams.get('id'), chunks: [] };
    network.feeds.push(feed);
    const response = await original(url, { ...init, signal: AbortSignal.any([init.signal, stream.signal]) });
    const decoder = new TextDecoder();
    return new Response(response.body.pipeThrough(new TransformStream({ transform(chunk, controller) {
      feed.chunks.push(decoder.decode(chunk, { stream: true }));
      controller.enqueue(chunk);
    } })), { headers: response.headers, status: response.status });
  };
}

export async function verifyLiveSession(t) {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const engine = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => engine.close());
  const outputs = [];
  const { root, cwd, requests } = await setupModel(t, undefined, { control(request, emit, end) {
    outputs.push({ emit, end });
    emit({ role: 'assistant', content: `block-${outputs.length}` });
    return true;
  } });
  await writeFile(join(cwd, 'sample.txt'), 'private-tool-result');
  const { base, code } = await launch(t, { defaultWorkspace: cwd, dataDir: root });
  const password = randomBytes(24).toString('hex');
  const errors = [];
  async function open(width, setup) {
    const login = browser(base);
    await login.state();
    const res = await login.request(setup ? '/api/setup' : '/api/login', setup ? { code, password } : { password });
    assert.ok(res.ok);
    const page = await engine.newPage({ viewport: { width, height: 800 }, colorScheme: setup ? 'light' : 'dark' });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const [name, value] = login.cookie.split('=');
    await page.context().addCookies([{ name, value, url: base }]);
    await page.addInitScript(intercept);
    await page.goto(base + '/interface/');
    await page.waitForFunction(() => network.feeds.at(-1)?.chunks.length);
    return page;
  }
  const desktop = await open(1280, true), mobile = await open(390, false);
  const first = await send(desktop, 'First task');
  await reply(desktop).getByText('block-1').waitFor();
  await select(mobile, 'First task');
  await reply(mobile).getByText('block-1').waitFor();
  await mobile.evaluate(() => network.cut());
  await mobile.getByText(chat.reconnecting).waitFor();
  outputs[0].emit({ tool_calls: [{ index: 0, id: 'call_test', type: 'function', function: { name: 'read', arguments: JSON.stringify({ path: 'sample.txt' }) } }] });
  outputs[0].emit({}, 'tool_calls'); outputs[0].end();
  await reply(desktop).getByText('block-2').waitFor();
  assert.equal(await reply(mobile).getByText('block-2').count(), 0);
  await mobile.evaluate(() => { network.pause = true; network.reconnect(); });
  await mobile.waitForFunction(() => !!network.release);
  outputs[1].emit({ content: '-during-read' });
  await mobile.waitForFunction(() => network.feeds.at(-1).chunks.join('').includes('during-read'));
  await mobile.evaluate(() => network.release());
  await reply(mobile).getByText('block-2-during-read', { exact: true }).waitFor();
  const tool = button(reply(mobile), i18n.ui.withMeta('read', chat.toolStatus.done));
  await tool.waitFor();
  if (!await reply(mobile).getByText('private-tool-result').isVisible()) await tool.click();
  await reply(mobile).getByText('private-tool-result').waitFor();
  await tool.click();
  await reply(mobile).getByText('private-tool-result').waitFor({ state: 'hidden' });
  assert.equal(await mobile.locator('[data-message=user]').count(), 1);
  await input(mobile).fill('keep this draft');
  await showSidebar(mobile);
  await button(sidebar(mobile), chat.create).click();
  const second = await send(mobile, 'Second task');
  await reply(mobile).getByText('block-3').waitFor();
  await mobile.waitForFunction(id => network.feeds.at(-1)?.id === id, second);
  outputs[1].emit({ content: '-only-first' });
  outputs[2].emit({ content: '-only-second' });
  await reply(desktop).getByText('block-2-during-read-only-first').waitFor();
  await reply(mobile).getByText('block-3-only-second').waitFor();
  assert.ok(!await desktop.evaluate(() => JSON.stringify(network.feeds).includes('only-second')));
  assert.ok(!await mobile.evaluate(() => JSON.stringify(network.feeds).includes('only-first')));
  assert.equal(await desktop.evaluate(() => network.feeds.at(-1).id), first);
  await desktop.close();
  outputs[1].emit({ content: '-sender-closed' });
  await select(mobile, 'First task');
  await reply(mobile).getByText('block-2-during-read-only-first-sender-closed').waitFor();
  assert.equal(await input(mobile).inputValue(), 'keep this draft');
  assert.equal(await tool.getAttribute('aria-expanded'), 'false');
  await button(mobile, chat.stop).click();
  await button(mobile, chat.send).waitFor();
  await mobile.waitForFunction(() => network.snapshots.some(query => query.includes('since=')));
  const reads = await mobile.evaluate(() => { network.cut(); return network.snapshots.length; });
  outputs[2].emit({ content: '-done' }); outputs[2].emit({}, 'stop'); outputs[2].end();
  await showSidebar(mobile);
  await mobile.evaluate(() => network.reconnect());
  await sidebar(mobile).getByRole('img', { name: chat.unread }).waitFor();
  assert.equal(await mobile.evaluate(() => network.snapshots.length), reads);
  await select(mobile, 'Second task');
  await reply(mobile).getByText('block-3-only-second-done').waitFor();
  await mobile.reload();
  await reply(mobile).getByText('block-3-only-second-done').waitFor();
  assert.equal(requests.length, 3);
  await mobile.evaluate(() => network.cut(false));
  await send(mobile, 'Brief requests only');
  await reply(mobile).getByText('block-4').waitFor();
  assert.ok(await mobile.evaluate(() => network.changes > 0));
  outputs[3].emit({ content: '-no-stream' });
  await reply(mobile).getByText('block-4-no-stream').waitFor();
  outputs[3].emit({}, 'stop'); outputs[3].end();
  await button(mobile, chat.send).waitFor();
  assert.equal(requests.length, 4);
  assert.equal(await mobile.locator('[data-message=user]').count(), 2);
  assert.deepEqual(errors, []);
}
