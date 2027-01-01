import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAssets } from '../source/backend/assets.ts';

function luminance(rgb) {
  const channels = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(rgb);
  assert.ok(channels, `Expected opaque button color: ${rgb}`);
  const [r, g, b] = channels.slice(1).map(n => Number(n) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

async function controlsPage(t) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const vendor = new URL('../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor/', import.meta.url);
  const { serve } = createAssets({ marked: new URL('marked.min.js', vendor), cjk: new URL('marked-cjk-friendly.min.js', vendor),
    highlight: new URL('highlight.min.js', vendor) });
  const server = createServer((req, res) => {
    if (req.url !== '/frontend/main.js') return serve(req.url, res);
    res.setHeader('Content-Type', 'text/javascript');
    res.end('');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { browser, url: `http://127.0.0.1:${server.address().port}/interface/` };
}

test('shared controls are independent of the page and viewport', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, url } = await controlsPage(t);
  for (const width of [320, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    await page.goto(url + 'login');
    const mobile = width === 320;
    const height = mobile ? 36 : 32;
    const dimensions = await page.evaluate(async mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      const ui = await import('/interface/components/index.js');
      const panel = document.createElement('div');
      panel.style.cssText = 'display:grid;gap:6px;width:260px';
      const choice = { value: 'a', options: [{ value: 'a', label: 'A' }] };
      const search = ui.createSearchInput({ value: 'abc' });
      const numeric = ui.createInput();
      numeric.inputMode = 'numeric';
      const controls = {
        input: ui.createInput(), numeric, search: search.root, password: ui.createAccessPasswordInput().root,
        select: ui.createSelect(choice).root, segmented: ui.createSegmented(choice).root,
        secondary: ui.createButton('Edit'), primary: ui.createButton('Save', { variant: 'primary' }),
        danger: ui.createButton('Delete', { variant: 'danger' }), access: ui.createAccessSubmit('Login'),
      };
      panel.append(...Object.values(controls));
      document.body.append(panel);
      const heights = Object.fromEntries(Object.entries(controls).map(([name, node]) => [name, node.offsetHeight]));
      const actions = [...panel.querySelectorAll('.ui-icon-btn')].map(button => {
        const box = button.getBoundingClientRect();
        const input = button.parentElement.querySelector('input').getBoundingClientRect();
        return [box.width, box.height, box.top - input.top, box.bottom - input.bottom];
      });
      const colors = [controls.primary, controls.access].map(button => {
        const { color, backgroundColor } = getComputedStyle(button);
        return [button.textContent, color, backgroundColor];
      });
      panel.remove();
      return { heights, actions, colors };
    }, mobile);
    for (const [name, actual] of Object.entries(dimensions.heights)) assert.equal(actual, height, `${name} at ${width}`);
    assert.deepEqual(dimensions.actions, Array(2).fill([height, height, 0, 0]));
    for (const [label, color, background] of dimensions.colors) {
      const fg = luminance(color), bg = luminance(background);
      const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
      assert.ok(ratio >= 4.5, `${label} contrast ${ratio} at ${width}`);
    }
    const { buttons, menus, widths } = await page.evaluate(async () => {
      const ui = await import('/interface/components/index.js');
      await document.fonts.ready;
      const host = document.getElementById('app');
      host.replaceChildren();
      const buttons = ['', 'ui-settings'].map(cls => {
        const panel = ui.el('div', cls);
        const row = ui.el('div', 'ui-row-control');
        row.style.width = '108px';
        const button = ui.createButton('LongAction'.repeat(5), { icon: 'plus' });
        row.append(button);
        panel.append(row);
        host.append(panel);
        const bounds = () => [button.offsetWidth, button.offsetHeight, button.scrollWidth];
        const before = bounds();
        button.setLoading(true);
        const busy = bounds();
        const blocked = button.disabled && button.ariaBusy === 'true';
        button.setLoading(false);
        return { before, busy, after: bounds(), blocked };
      });
      const menus = [32, 280].map(size => {
        const trigger = ui.el('button');
        trigger.style.cssText = `width:${size}px;font-size:${size / 4}px`;
        host.append(trigger);
        ui.openPopoverMenu({ trigger, items: [{ value: '1', label: 'GPT-5.4 mini' }] });
        const menu = document.querySelector('.ui-menu');
        const label = menu.querySelector('.ui-menu-label');
        const rect = menu.getBoundingClientRect();
        const result = [rect.width, rect.left >= 8, rect.right <= innerWidth - 8, label.scrollWidth <= label.clientWidth];
        ui.closeMenu();
        return result;
      });
      const normal = ui.createButton('OK');
      const save = ui.createButton('OK', { variant: 'primary' });
      const body = ui.el('div');
      const modal = ui.el('div', 'ui-modal');
      modal.append(body);
      host.append(normal, modal);
      ui.setFormActions(body, { submit: save, isDirty: () => true });
      return { buttons, menus, widths: [normal.offsetWidth, save.offsetWidth] };
    });
    assert.deepEqual(widths, [64, 80]);
    assert.deepEqual(buttons[0], buttons[1]);
    const { before, busy, after, blocked } = buttons[0];
    assert.ok(blocked && before[0] <= 108 && before[1] > height && before[2] <= before[0]);
    assert.deepEqual(before, busy);
    assert.deepEqual(before, after);
    assert.deepEqual(menus[0], menus[1]);
    assert.deepEqual(menus[0].slice(1), [true, true, true]);
    await page.close();
  }
});

test('status and search text contrasts with its rendered surface in both themes', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { browser, url } = await controlsPage(t);
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto(url);
  const failures = [];
  for (const theme of ['light', 'dark']) {
    await page.evaluate(async theme => {
      document.documentElement.dataset.theme = theme;
      const ui = await import('/interface/components/index.js');
      const { renderAnswer } = await import('/interface/components/answer.js');
      const host = document.getElementById('app');
      const stream = ui.el('div', 'sense-stream');
      stream.append(...renderAnswer({ parts: [{ role: 'assistant', text: '[Link](https://example.org)' }] }, {}),
        ui.el('mark', '', 'Match'));
      const option = ui.createSearchItem({ title: 'Match', detail: 'Detail' });
      ui.createSearchHighlighter('Match')(option.querySelector('.ui-search-item-title'));
      const parts = ['running', 'failed', 'done'].map(status => ({ role: 'tool', name: 'Tool', text: '', args: {}, status }));
      host.replaceChildren(stream, option, ...renderAnswer({ parts }, { tools: 'expanded' }),
        ui.createButton('Remove', { variant: 'destructive' }), ui.createButton('Save', { variant: 'primary' }),
        ui.createAccessSubmit('Login'), ui.createButton('Delete', { variant: 'danger' }));
    }, theme);
    const pairs = [];
    async function check(...selectors) {
      pairs.push(...await page.evaluate(selectors => {
        // Resolve CSS color-mix and translucent surfaces from the body up, not against assumed white.
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        function paint(color) {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
          return `rgb(${r}, ${g}, ${b})`;
        }
        return selectors.map(selector => {
          const node = document.querySelector(selector);
          const backgrounds = [];
          for (let el = node; el; el = el.parentElement) backgrounds.unshift(getComputedStyle(el).backgroundColor);
          ctx.clearRect(0, 0, 1, 1);
          const bg = backgrounds.map(paint).at(-1);
          return [selector, paint(getComputedStyle(node).color), bg];
        });
      }, selectors));
    }
    await check('.markdown a', '.sense-stream mark', '.ui-search-item mark',
      '.running .ui-details-meta', '.error .ui-details-meta', '.error .ui-details-badge',
      '.ui-details:not(.running,.error) .ui-details-meta', '.ui-btn.destructive', '.ui-btn.primary', '.ui-access-submit', '.ui-btn.danger');
    await page.locator('.ui-search-item').evaluate(item => { item.ariaSelected = 'true'; });
    await check('[aria-selected=true] mark', '[aria-selected=true] .ui-search-item-detail');
    for (const [target, ...text] of [
      ['.ui-search-item', 'mark', '.ui-search-item-detail'],
      ['.running summary', '.ui-details-meta'], ['.error summary', '.ui-details-badge', '.ui-details-meta'],
      ['.ui-details:not(.running,.error) summary', '.ui-details-meta'], ['.ui-btn.destructive', '.ui-btn-label'],
      ['.ui-btn.primary', '.ui-btn-label'], ['.ui-access-submit', '.ui-btn-label'], ['.ui-btn.danger', '.ui-btn-label'],
    ]) {
      await page.locator(target).hover();
      await check(...text.map(item => `${target}:hover ${item}`));
      await page.mouse.down();
      await check(...text.map(item => `${target}:active ${item}`));
      await page.mouse.up();
    }
    for (const [selector, fg, bg] of pairs) {
      const a = luminance(fg), b = luminance(bg);
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      if (ratio < 4.5) failures.push(`${theme} ${selector}: ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, []);
});
