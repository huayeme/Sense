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
      const numeric = ui.createInput();
      numeric.inputMode = 'numeric';
      const controls = {
        input: ui.createInput(), numeric, password: ui.createAccessPasswordInput().root,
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
    assert.deepEqual(dimensions.actions, Array(1).fill([height, height, 0, 0]));
    for (const [label, color, background] of dimensions.colors) {
      const fg = luminance(color), bg = luminance(background);
      const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
      assert.ok(ratio >= 4.5, `${label} contrast ${ratio} at ${width}`);
    }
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
