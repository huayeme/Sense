import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';

// As with the other browser tests, set CHROMIUM_PATH and provide playwright-core.
test('React UI components', { skip: !process.env.CHROMIUM_PATH }, async t => {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const { build } = await import('vite');
  const [{ output }] = await build({
    configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: 'tests/ui-fixture.jsx', formats: ['iife'], name: 'fixture' } },
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(3000);
  await page.addStyleTag({ content: output.find(file => file.fileName.endsWith('.css')).source });
  await page.addScriptTag({ content: output.find(file => file.type === 'chunk').code });

  await t.test('edits preserve indentation and newlines, but reject blank and unchanged input', async () => {
    await page.evaluate(() => fixture.render('editor'));
    const save = page.getByRole('button', { name: 'Save' });
    assert.ok(await save.isDisabled());
    await page.getByRole('textbox').fill('  \n');
    assert.ok(await save.isDisabled());
    for (const value of ['    code', 'code\n']) {
      await page.getByRole('textbox').fill(value);
      await save.click();
      assert.equal(await page.evaluate(() => window.saved), value);
    }
  });

  await t.test('stale clipboard completions cannot affect new values or unmounted buttons', async () => {
    await page.evaluate(() => {
      window.errors = 0;
      window.writes = [];
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: () => new Promise((resolve, reject) => writes.push({ resolve, reject })),
      } });
    });
    const copy = async text => {
      await page.evaluate(text => fixture.render('copy', { text }), text);
      await page.getByRole('button', { name: 'Copy', exact: true }).click();
    };
    await copy('A');
    await copy('B');
    await copy('A');
    await page.evaluate(() => writes[0].resolve());
    assert.equal(await page.getByRole('button').getAttribute('aria-busy'), 'true');
    await page.evaluate(() => writes[2].resolve());
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    await page.evaluate(() => writes[1].reject());
    assert.equal(await page.getByRole('button').getAttribute('aria-label'), 'Copied');
    await copy('C');
    await page.evaluate(() => { fixture.render(null); writes[3].reject(); });
    assert.equal(await page.evaluate(() => window.errors), 0);
  });

  await t.test('adaptive grids fill remaining width without displacing adjacent controls', async () => {
    await page.evaluate(() => fixture.render('layout'));
    const gaps = await page.getByRole('group').evaluateAll(groups => groups.map(group => {
      const grid = group.querySelector('[data-columns]');
      const button = group.querySelector('button');
      const reserved = button ? button.offsetWidth + parseFloat(getComputedStyle(group).gap) : 0;
      return group.clientWidth - grid.clientWidth - reserved;
    }));
    assert.deepEqual(gaps, [0, 0, 0, 0]);
  });

  await t.test('mobile navigation centers a single line with or without a back button', async () => {
    for (const back of [true, false]) {
      await page.evaluate(back => fixture.render('layout', { back }), back);
      const centered = await page.getByRole('navigation').evaluate(nav => {
        const text = document.createRange();
        text.selectNodeContents(nav.querySelector('h2'));
        const center = rect => rect.left + rect.width / 2;
        return text.getClientRects().length === 1 &&
          Math.abs(center(text.getBoundingClientRect()) - center(nav.getBoundingClientRect())) < 1;
      });
      assert.ok(centered);
    }
  });

  await t.test('card and switch are independent; detail and edit share a panel with fixed actions', async () => {
    await page.setViewportSize({ width: 320, height: 480 });
    await page.evaluate(() => fixture.render('models'));
    const card = page.getByRole('article', { name: 'A', exact: true });
    const open = card.getByRole('button');
    const dialog = page.getByRole('dialog');
    const offset = await card.evaluate(el => {
      const center = node => { const box = node.getBoundingClientRect(); return box.y + box.height / 2; };
      return center(el.querySelector('h3').parentElement) - center(el.querySelector('[role=switch]'));
    });
    assert.ok(Math.abs(offset) < 1);
    await card.getByRole('switch').click();
    assert.equal(await page.evaluate(() => window.toggled), 'A');
    assert.equal(await dialog.count(), 0);
    await open.press('Enter');
    await dialog.getByText((8192).toLocaleString(i18n.app.locale)).waitFor();
    const button = name => dialog.getByRole('button', { name, exact: true });
    await button('Edit').click();
    const capacity = dialog.getByRole('textbox', { name: i18n.models.contextWindow });
    assert.equal(await capacity.inputValue(), '8192');
    await capacity.fill('2048');
    await button('Cancel').click();
    await button('Edit').click();
    assert.equal(await capacity.inputValue(), '8192');
    const save = button('Save');
    const position = await save.boundingBox();
    assert.ok(position.y + position.height <= 480);
    await dialog.getByRole('textbox', { name: i18n.models.cacheWrite }).fill('0');
    assert.deepEqual(await save.boundingBox(), position);
    await save.click();
    assert.equal(await page.evaluate(() => window.saved.cost.cacheWrite), '0');
    await button('Edit').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await open.and(page.locator(':focus')).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await t.test('only removal of a focused card moves focus: next, previous, then filter', async () => {
    const render = enabled => page.evaluate(enabled => fixture.render('models', { enabled }), enabled);
    await render(['A', 'B', 'C']);
    const filter = page.getByRole('combobox');
    await filter.click();
    await page.getByRole('option', { name: i18n.providers.connectedModels }).click();
    const toggle = id => page.getByRole('switch', { name: i18n.prompts.enable(id) });
    const focused = el => el.evaluate(node => node === document.activeElement);
    await toggle('B').press('Space');
    await render(['A', 'B', 'C']);
    assert.ok(await focused(toggle('B')));
    await render(['A', 'C']);
    assert.ok(await focused(toggle('C')));
    await render(['A']);
    assert.ok(await focused(toggle('A')));
    await render([]);
    assert.ok(await focused(filter));
    await render(['A', 'B']);
    await page.getByRole('button', { name: i18n.models.openDetail('A') }).focus();
    await render(['B']);
    assert.ok(await focused(page.getByRole('button', { name: i18n.models.openDetail('B') })));
    await toggle('B').press('Space');
    await page.getByRole('searchbox').focus();
    await render([]);
    assert.ok(await focused(page.getByRole('searchbox')));
  });
});
