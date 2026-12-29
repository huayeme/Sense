import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { createAssets } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

// Set CHROMIUM_PATH and install playwright-core to run the browser checks.
test('provider forms keep nested panels, prices and secondary actions visible', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const { serve } = createAssets({});
  const server = createServer((req, res) => {
    if (req.url === '/frontend/main.js') {
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(`import { providerSettings } from '/interface/features/providers.js';
        document.documentElement.dataset.theme = 'light';
        const host = document.getElementById('app');
        host.className = 'ui-settings';
        const modal = { pushSubpage({render}) {
          const body = document.createElement('div');
          body.className = 'ui-modal-subpage-body';
          host.replaceChildren(body);
          render(body, {});
        }};
        host.append(providerSettings({}, {providers: []}, modal).render());`);
    }
    return serve(req.url, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/interface/login`);
  await page.getByText(i18n.custom.addProvider, { exact: true }).click();
  const add = page.getByText(i18n.providers.addModel, { exact: true });
  for (const width of [320, 390, 768, 861, 1366]) {
    const mobile = width <= 860;
    await page.setViewportSize({width, height: 820});
    await page.evaluate(mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
    }, mobile);
    const result = await page.evaluate(() => {
      const rect = n => n.getBoundingClientRect();
      const gap = (a,b) => Math.round(rect(b).top - rect(a).bottom);
      const [basic, headers, model] = document.querySelectorAll('.ui-section');
      const button = document.querySelector('.ui-repeatable-fields > button');
      const style = getComputedStyle(button);
      let surface = button.parentElement;
      while (surface.parentElement && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') {
        surface = surface.parentElement;
      }
      return [gap(basic, headers), gap(headers, model), gap(model, button),
        document.querySelectorAll('.ui-field-group input').length,
        document.querySelectorAll('details').length,
        style.borderColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== getComputedStyle(surface).backgroundColor,
        document.documentElement.scrollWidth <= innerWidth];
    });
    const gap = mobile ? 16 : 24;
    assert.deepEqual(result, [gap, gap, 12, 4, 0, true, true]);
  }
  await page.getByText(i18n.providers.addRow, {exact:true}).click();
  assert.equal(await page.locator('.ui-kv-row input:focus').count(), 1);
  await add.click();
  assert.equal(await page.locator('.ui-repeatable-fields .ui-section:last-child input:focus').count(), 1);
  assert.equal(await page.locator('.ui-field-group input:visible').count(), 8);
  await page.locator('.ui-remove-field').first().click();
  assert.equal(await page.locator('.ui-repeatable-fields > button:focus').count(), 1);
  assert.equal(await page.locator('.ui-repeatable-fields .ui-section-title').textContent(), i18n.models.info);
});
