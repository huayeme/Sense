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
    await page.evaluate(() => fixture.render('copy-input', { text: 'Path' }));
    const action = page.getByRole('button');
    await action.evaluate(button => { button.click(); button.click(); });
    assert.equal(await page.evaluate(() => writes.length), 5);
    await page.evaluate(() => writes[4].reject());
    await page.getByRole('button', { name: 'Failed' }).click();
    await page.evaluate(() => writes[5].resolve());
    await page.getByRole('button', { name: 'Copied' }).waitFor();
  });

  await t.test('suffix fields reflect input state and both option lists reveal only truncated labels', async () => {
    const text = 'Long label '.repeat(20).trim();
    await page.mouse.move(0, 0);
    await page.evaluate(text => fixture.render('fields', { text }), text);
    const price = page.getByLabel('Price');
    const fill = input => input.evaluate(node => getComputedStyle(node.parentElement).backgroundColor);
    assert.notEqual(await fill(price), await fill(page.getByLabel('Fixed')));
    const border = await price.evaluate(node => getComputedStyle(node.parentElement).borderColor);
    await price.hover();
    await page.waitForFunction(before => getComputedStyle(document.querySelector('[data-suffix]')).borderColor !== before, border);
    for (const name of ['Select', 'Search']) {
      await page.getByRole('combobox', { name }).click();
      for (const label of ['Short', text]) {
        const item = page.getByRole('option', { name: label }).getByText(label);
        await item.hover();
        assert.equal(await item.getAttribute('title'), label === text ? text : null);
      }
      await page.keyboard.press('Escape');
      await page.getByRole('listbox').waitFor({ state: 'hidden' });
    }
  });

  await t.test('long model names leave room for all card actions', async () => {
    for (const width of [320, 390, 600, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(width => fixture.render('cards', { text: 'LongName'.repeat(12),
        platform: width <= 860 ? 'mobile' : 'desktop' }), width);
      const card = page.getByRole('article').first();
      assert.equal(await card.getByRole('button').count(), 2);
      assert.ok(await card.evaluate(node => {
        const box = node.getBoundingClientRect();
        const heading = node.querySelector('h3').getBoundingClientRect();
        const toggle = node.querySelector('[role=switch]').getBoundingClientRect();
        return node.scrollWidth <= node.clientWidth && toggle.right <= box.right &&
          heading.right <= node.querySelector('button').getBoundingClientRect().left;
      }), `width ${width}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await t.test('model columns follow their container, not the site layout', async () => {
    for (const platform of ['mobile', 'desktop']) {
      await page.evaluate(platform => fixture.render('models', { platform }), platform);
      for (const [width, columns] of [[559, 1], [560, 2], [975, 2], [976, 3]]) {
        const positions = await page.getByRole('article').evaluateAll((cards, width) => {
          const main = document.querySelector('main');
          main.style.width = `${width}px`;
          const positions = cards.map(card => card.getBoundingClientRect().top);
          main.style.removeProperty('width');
          return positions;
        }, width);
        assert.equal(positions.filter(y => y === positions[0]).length, columns, `${platform} ${width}`);
      }
    }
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

  await t.test('field labels agree, group titles stand out and composer text stays legible', async () => {
    const style = text => page.getByText(text, { exact: true }).evaluate(el => {
      const { fontSize, lineHeight, fontWeight, color } = getComputedStyle(el);
      return { fontSize, lineHeight, fontWeight, color };
    });
    for (const platform of ['desktop', 'mobile']) for (const theme of ['light', 'dark']) {
      await page.evaluate(props => fixture.render('typography', props), { platform, theme, text: 'High' });
      const field = await style('Field');
      assert.deepEqual(await style('Setting'), field);
      assert.deepEqual(await style('Mode'), field);
      const group = i18n.providers.group(i18n.providers.statusOnline, 1);
      await page.getByRole('heading', { name: group, exact: true }).waitFor();
      assert.ok(+(await style(group)).fontWeight > +(await style('Hint')).fontWeight);
      const ratios = await page.getByRole('group', { name: i18n.chat.message, exact: true }).evaluate(frame => {
        const luminance = rgb => {
          const [r, g, b] = rgb.match(/\d+/g).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const background = luminance(getComputedStyle(frame).backgroundColor);
        const colors = [getComputedStyle(frame.querySelector('textarea'), '::placeholder').color,
          ...Array.from(frame.querySelectorAll('[data-picker]'), el => getComputedStyle(el).color)];
        return colors.map(color => {
          const text = luminance(color);
          return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
        });
      });
      assert.equal(ratios.length, 3);
      assert.ok(ratios.every(ratio => ratio >= 4.5), `${platform} ${theme}: ${ratios}`);
    }
  });

  await t.test('compact settings reserve room for the action when text is enlarged', async () => {
    await page.evaluate(() => fixture.render('typography', { text: 'High' }));
    const button = page.getByRole('button', { name: 'Change', exact: true });
    const style = await page.addStyleTag({ content: 'html { font-size: 150% } main { width: 254px }' });
    try {
      assert.ok(await button.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode());
        return text.getClientRects().length === 1 && rect.right <= el.parentElement.getBoundingClientRect().right + 1;
      }));
    } finally { await style.evaluate(el => el.remove()); }
  });

  const vendor = 'node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/';
  for (const path of [vendor + 'marked.min.js', vendor + 'marked-cjk-friendly.min.js', 'vendor/marked-footnote/dist/index.umd.js']) {
    await page.addScriptTag({ path });
  }
  await t.test('Markdown heading levels remain distinct without shrinking body text', async () => {
    const text = Array.from({ length: 6 }, (_, i) => `${'#'.repeat(i + 1)} **Title**\n\nBody`).join('\n\n');
    for (const platform of ['desktop', 'mobile']) {
      await page.evaluate(props => fixture.render('markdown', props), { platform, text });
      const sizes = await page.getByRole('heading').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node.querySelector('strong'));
        return [parseFloat(style.fontSize), style.fontWeight, style.color];
      }));
      assert.equal(sizes.length, 6);
      assert.equal(new Set(sizes.map(s => s.join(':'))).size, 6);
      const body = await page.getByText('Body').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      assert.equal(body, platform === 'desktop' ? 15 : 17);
      assert.ok(sizes.slice(0, 4).every(([size], i) => size > sizes[i + 1][0]));
      assert.ok(sizes.every(([size]) => size >= body));
    }
  });

  await t.test('nested Markdown tasks and links use library controls and preserve footnotes', async () => {
    const text = '- [x] Done\n- [ ] [**Later**](https://example.org)\n\nNote[^1]\n\n[^1]: Details';
    await page.evaluate(text => fixture.render('markdown', { text }), text);
    const tasks = page.locator('li [role=checkbox]');
    assert.equal(await tasks.count(), 2);
    assert.ok(await tasks.first().isChecked() && !await tasks.last().isChecked());
    assert.ok(await tasks.first().isDisabled() && await tasks.last().isDisabled());
    const link = page.getByRole('link', { name: 'Later' });
    assert.ok(await link.locator('strong').isVisible());
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    const note = page.locator('sup a');
    await note.click();
    assert.equal(await note.getAttribute('href'), await page.evaluate(() => '#' + document.activeElement.id));
  });

  await t.test('settings keep the same draft across narrow, split and nested views', async () => {
    const show = options => page.evaluate(options => fixture.render('settings', options), options);
    const back = page.getByRole('button', { name: 'Back' });
    const directory = page.locator('nav');
    const draft = page.getByLabel('Draft');
    await show({});
    assert.ok(await directory.isVisible() && await draft.isHidden() && await back.isHidden());
    await show({ current: 'user' });
    assert.ok(await directory.isHidden() && await back.isVisible());
    await draft.fill('unsubmitted');
    const wide = { platform: 'desktop', current: 'user' };
    await show(wide);
    assert.ok(await directory.isVisible() && await draft.isVisible() && await back.isHidden());
    const rail = await directory.boundingBox();
    await show({ ...wide, child: true });
    assert.deepEqual(await directory.boundingBox(), rail);
    assert.ok(await draft.isHidden() && await back.isVisible());
    const child = page.getByText('Child page');
    assert.ok((await child.boundingBox()).x >= rail.x + rail.width);
    await show({ current: 'user', child: true });
    assert.ok(await directory.isHidden() && await child.isVisible() && await back.isVisible());
    await show(wide);
    assert.equal(await draft.inputValue(), 'unsubmitted');
  });

  await t.test('model cards expose only the enable switch', async () => {
    await page.setViewportSize({ width: 320, height: 480 });
    await page.evaluate(() => fixture.render('models'));
    const card = page.getByRole('article', { name: 'A', exact: true });
    assert.equal(await card.getByRole('button').count(), 0);
    const offset = await card.evaluate(el => {
      const center = node => { const box = node.getBoundingClientRect(); return box.y + box.height / 2; };
      return center(el.querySelector('h3').parentElement) - center(el.querySelector('[role=switch]'));
    });
    assert.ok(Math.abs(offset) < 1);
    await card.getByRole('switch').click();
    assert.equal(await page.evaluate(() => window.toggled), 'A');
    assert.equal(await page.getByRole('dialog').count(), 0);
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
    await render(['B']);
    await toggle('B').press('Space');
    await page.getByRole('searchbox').focus();
    await render([]);
    assert.ok(await focused(page.getByRole('searchbox')));
  });
});
