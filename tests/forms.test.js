import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAssets } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

test('settings forms do not introduce collapsible fields', () => {
  const files = [...globSync('source/interface/features/*.ts'), 'source/interface/components/index.ts'];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /(?:el|createElement)\(\s*['"]details['"]|<details\b|createDisclosure/, file);
  }
});

test('theme selection cannot change feature logic or page layout', () => {
  for (const file of globSync('source/interface/{features,components,desktop,mobile}/**/*.ts')) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /dataset\.theme|data-theme|prefers-color-scheme/, file);
  }
  for (const file of globSync('source/interface/**/*.css')) {
    const css = readFileSync(file, 'utf8');
    for (const [, declarations] of css.matchAll(/\[data-theme[^\]]*\][^{]*\{([^}]*)\}/g)) {
      for (const rule of declarations.split(';').map(line => line.trim()).filter(Boolean)) {
        assert.match(rule, /^(?:--[\w-]+|color-scheme|filter):/, `${file}: ${rule}`);
      }
    }
  }
});

// Set CHROMIUM_PATH and install playwright-core to run the browser checks.
for (const theme of ['light', 'dark']) test(`provider directory, login and forms (${theme})`, {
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
        document.documentElement.dataset.theme = '${theme}';
        const host = document.getElementById('app');
        host.className = 'ui-settings';
        const modal = { pushSubpage({render}) {
          const body = document.createElement('div');
          body.className = 'ui-modal-subpage-body';
          const panel = document.createElement('div');
          panel.className = 'ui-modal';
          panel.append(body);
          host.replaceChildren(panel);
          render(body, {});
        }};
        const models = [{id: 'sample', name: 'Sample', enabled: true, contextWindow: 4096, maxTokens: 512}];
        const providers = [
          {id: 'offline', name: 'Offline', connected: false, supports: ['apikey'], models: []},
          {id: 'online', name: 'Online', connected: true, supports: ['apikey'], models},
          {id: 'anthropic', name: 'Anthropic', connected: false, supports: ['oauth', 'apikey'], models: []},
        ];
        host.append(providerSettings({}, {providers}, modal).render());`);
    }
    return serve(req.url, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/interface/login`);
  async function checkNeutralChoices() {
    await page.mouse.move(0, 0);
    const choices = page.locator('.ui-login-choice');
    const styles = await choices.evaluateAll(buttons => buttons.map(button => {
      const style = getComputedStyle(button);
      return [style.backgroundColor, style.borderColor, style.color, style.boxShadow];
    }));
    assert.equal(styles.length, 2);
    assert.deepEqual(styles[0], styles[1]);
    assert.equal(await page.locator('.ui-login-choice:is(:focus, [aria-selected=true], [aria-pressed=true])').count(), 0);
  }
  for (const mobile of [false, true]) {
    const sizes = await page.evaluate(async mobile => {
      const { createIconButton } = await import('/interface/components/index.js');
      document.documentElement.toggleAttribute('data-mobile', mobile);
      const host = document.createElement('div');
      host.className = 'sense-chat-pane';
      host.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center';
      document.body.append(host);
      const results = ['settings', 'logout', 'send', 'stop', 'plus'].map(name => {
        const bar = document.createElement('div');
        bar.className = name === 'settings' ? 'ui-topbar' : 'ui-composer-bar';
        const button = createIconButton(name, { label: name, variant: name === 'logout' ? 'destructive' : undefined });
        if (name === 'send' || name === 'stop') button.classList.add('ui-send-button');
        bar.append(button);
        host.replaceChildren(bar);
        const r = button.getBoundingClientRect();
        const icon = button.querySelector('svg').getBoundingClientRect();
        const bg = getComputedStyle(button, '::before');
        const hit = x => button.contains(document.elementFromPoint(x, r.top + 16));
        return [r.width, r.height, icon.width, icon.height, bg.width, bg.height, bg.borderRadius,
          hit(r.left - 1), hit(r.left + 1), hit(r.right - 1), hit(r.right + 1)];
      });
      host.remove();
      document.documentElement.removeAttribute('data-mobile');
      return results;
    }, mobile);
    const side = mobile ? 36 : 32;
    for (const size of sizes) assert.deepEqual(size, [side, side, 18, 18, `${side}px`, `${side}px`, '8px', false, true, true, false]);
  }
  const rows = page.locator('.ui-directory-group button');
  assert.deepEqual(await rows.allTextContents(), ['Online' + i18n.providers.enabledCount(1, 1), 'Offline' + i18n.providers.apiKey,
    'Anthropic' + i18n.providers.oauthAccount + ' / ' + i18n.providers.apiKey]);
  await rows.last().click();
  await checkNeutralChoices();
  assert.deepEqual(await page.locator('.ui-login-choice').allTextContents(),
    [i18n.login.claude, i18n.login.connectWith(i18n.providers.apiKey)]);
  assert.equal(await page.getByText(i18n.custom.list, {exact: true}).count(), 0);
  await page.locator('.ui-login-choice').last().click();
  assert.equal(await page.locator('.ui-login-stage input[type=password]').count(), 1);
  const credential = page.locator('.ui-login-stage input[type=password]');
  await credential.fill('sample');
  const before = await credential.boundingBox();
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
  });
  assert.deepEqual(await credential.boundingBox(), before);
  assert.equal(await credential.inputValue(), 'sample');
  await page.reload();
  await rows.nth(1).click();
  assert.equal(await page.getByText(i18n.custom.list, {exact: true}).count(), 0);
  assert.equal(await page.locator('input[type=password]').count(), 1);
  await page.reload();
  await page.locator('.ui-search input').fill('sample');
  assert.deepEqual(await rows.allTextContents(), ['OnlineSample']);
  await rows.first().click();
  assert.equal(await page.locator('.ui-search input').inputValue(), 'sample');
  const toolbar = page.locator('.ui-model-catalog .ui-search-toolbar');
  const manage = toolbar.getByRole('button', { name: i18n.providers.manageConnection });
  const addModel = toolbar.getByRole('button', { name: i18n.providers.addModel });
  assert.ok(await manage.isVisible());
  assert.equal(await addModel.count(), 0);
  await page.reload();
  // Exercise both levels of back navigation with the production modal stack.
  await page.evaluate(async () => {
    const { createNavigationModal } = await import('/interface/components/index.js');
    const { providerSettings } = await import('/interface/features/providers.js');
    const host = document.getElementById('app');
    host.replaceChildren();
    const provider = { id: 'sample', name: 'Sample', connected: true, removable: true,
      connection: 'apikey', supports: ['apikey'], canAddModels: true, models: [
        { id: 'built-in', name: 'Built-in', image: true, thinking: true, contextWindow: 128000, maxTokens: 8192,
          enabled: true, cost: { input: 1.32, output: 3.96, cacheRead: 0.044, cacheWrite: 0 } },
        { id: 'manual', name: 'LongName'.repeat(12), manual: true, selected: true, enabled: false, contextWindow: 4096, maxTokens: 512 },
      ] };
    const local = { id: 'local', name: 'Local', connected: true, custom: true, supports: [],
      protocol: 'openai-completions', baseUrl: 'https://example.org/v1', connection: 'local', models: provider.models };
    const catalog = { providers: [provider, local] };
    const actions = {
      logout: async () => { provider.connected = provider.removable = false; },
      changeProvider: async ({ op, provider: id, name, modelId, enabled }) => {
        if (op === 'save' && id === local.id) { local.name = name; return; }
        if (op === 'remove' && id === local.id) { catalog.providers = [provider]; return; }
        const model = provider.models.find(m => m.id === modelId);
        model.selected = enabled;
        model.enabled = enabled && !model.manual;
      },
    };
    const modal = createNavigationModal({
      title: 'Settings', background: host, categories: [{ id: 'models', label: 'Models' }],
      renderContent(body) {
        const navigation = { pushSubpage: page => modal.pushSubpage(page) };
        body.append(providerSettings(actions, catalog, navigation, () => {}).render());
      },
    });
    modal.open();
  });
  await rows.last().click();
  assert.ok(await addModel.isVisible());
  assert.ok(await manage.isVisible());
  const removeProvider = page.getByRole('button', { name: i18n.custom.deleteProvider });
  assert.equal(await removeProvider.count(), 0);
  await manage.click();
  assert.ok(await page.getByText('https://example.org/v1').isVisible());
  await page.getByRole('button', { name: i18n.custom.edit, exact: true }).click();
  await page.locator('.ui-modal-subpage:visible input').first().fill('Renamed');
  await page.getByRole('button', { name: i18n.prompts.save, exact: true }).click();
  await removeProvider.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.ui-modal-head .ui-topbar-title').textContent(), 'Renamed');
  await manage.click();
  await removeProvider.click();
  await page.locator('.ui-dialog .danger').click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.ok((await rows.first().innerText()).includes(i18n.providers.enabledCount(2, 2)));
  await rows.first().click();
  const cards = page.locator('.ui-model-card');
  assert.equal(await cards.count(), 2);
  assert.equal(await cards.first().locator('button:not(.ui-model-limit), a, [role=button]').count(), 0);
  assert.equal(await cards.last().locator('.ui-icon-btn').count(), 1);
  assert.equal(await cards.first().locator('.ui-model-capabilities .ui-icon').count(), 3);
  assert.deepEqual(await cards.first().locator('dd').allTextContents(), ['128K', '8.2K', '$1.32/M', '$3.96/M', '$0.044/M', '$0/M']);
  assert.deepEqual(await cards.last().locator('dd').allTextContents(), ['4.1K', '512', ...Array(4).fill(i18n.ui.missing)]);
  const capacity = cards.first().locator('.ui-model-limit').first();
  await capacity.click();
  assert.equal(await capacity.textContent(), '128000');
  await capacity.press('Enter');
  assert.equal(await capacity.textContent(), '128K');
  for (const width of [320, 390, 768, 861, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.evaluate(mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      return [...document.querySelectorAll('.ui-model-catalog, .ui-model-card, .ui-model-facts, .ui-model-name')]
        .every(node => node.scrollWidth <= node.clientWidth + 1);
    }, width <= 860);
    assert.ok(fits, `model layout at ${width}`);
    const aligned = await toolbar.evaluate((bar, height) => {
      const rects = [...bar.querySelectorAll('input, .ui-search-filter, .ui-model-controls button')].map(el => el.getBoundingClientRect());
      return rects.length === 4 && rects.every(r => r.top === rects[0].top && r.height === height)
        && rects[3].right === bar.getBoundingClientRect().right;
    }, width <= 860 ? 36 : 32);
    assert.ok(aligned, `model toolbar at ${width}`);
  }
  const units = cards.locator('.ui-model-unit');
  const query = page.locator('.ui-model-catalog input[type=search]');
  assert.equal(await units.count(), 4);
  assert.ok(await cards.last().getByRole('switch').isChecked());
  assert.ok(await cards.last().getByText(i18n.models.unavailable).isVisible());
  const catalogText = await page.locator('.ui-model-catalog').innerText();
  for (const text of [i18n.providers.enabledCount(2, 2), i18n.providers.statusOnline, i18n.models.priceUnit]) {
    assert.ok(!catalogText.includes(text));
  }
  await query.fill('manual');
  assert.equal(await cards.count(), 1);
  assert.equal(await units.count(), 0);
  await query.fill('not-a-model');
  assert.equal(await cards.count(), 0);
  assert.equal(await units.count(), 0);
  await query.fill('');
  assert.equal(await units.count(), 4);
  // Vary the actual content width without changing the viewport or device mode.
  const grid = await page.locator('.ui-model-catalog').evaluate(panel => {
    const list = panel.querySelector('.ui-model-list');
    const results = [38, 39, 58, 59, 60].map(width => {
      panel.style.width = `${width}rem`;
      const columns = node => getComputedStyle(node).gridTemplateColumns.split(' ').length;
      const positions = [...list.children].map(card => [...card.querySelectorAll('.ui-model-capabilities, .ui-model-facts')]
        .map(node => node.getBoundingClientRect().top));
      return [columns(list), ...[...list.querySelectorAll('.ui-model-facts')].map(columns),
        positions[0].every((y, i) => y === positions[1][i])];
    });
    panel.style.removeProperty('width');
    return results;
  });
  assert.deepEqual(grid, [1, 2, 2, 3, 3].map(columns => [columns, 2, 2, 2, 2, columns > 1]));
  await cards.first().locator('h4').click();
  assert.equal(await page.locator('.ui-modal-subpage').count(), 1);
  await page.locator('.ui-search-filter').click();
  await page.locator('.ui-menu-item').filter({ hasText: i18n.providers.connectedModels }).click();
  assert.equal(await cards.count(), 2);
  await cards.last().locator('.ui-switch').click();
  await cards.last().getByText(i18n.models.unavailable).waitFor({ state: 'hidden' });
  assert.equal(await cards.count(), 1);
  await cards.first().locator('.ui-switch').click();
  await page.locator('.ui-model-list .ui-empty').waitFor();
  await page.locator('.ui-search-filter').click();
  await page.locator('.ui-menu-item').filter({ hasText: i18n.providers.allModels }).click();
  assert.equal(await cards.count(), 2);
  assert.ok(!await cards.first().getByRole('switch').isChecked());
  await cards.last().locator('.ui-icon-btn').click();
  await page.locator('.ui-modal-subpage:visible .ui-field-group').waitFor();
  await page.keyboard.press('Escape');
  await manage.click();
  await page.locator('.ui-modal-subpage:visible .destructive').click();
  await page.locator('.ui-dialog .destructive').click();
  await rows.first().waitFor({ state: 'visible' });
  assert.equal(await page.locator('.ui-modal-subpage').count(), 0);
  await rows.first().click();
  assert.ok(await page.locator('.ui-login-stage input[type=password]').isVisible());
  await page.reload();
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
  const addHeader = page.getByRole('button', { name: i18n.providers.addRow, exact: true });
  assert.equal(await addHeader.innerText(), i18n.ui.add);
  assert.ok(await page.locator('.ui-field-list').isHidden());
  await addHeader.click();
  assert.equal(await page.locator('.ui-kv-row input:focus').count(), 1);
  await add.click();
  assert.equal(await page.locator('.ui-repeatable-fields .ui-section:last-child input:focus').count(), 1);
  assert.equal(await page.locator('.ui-field-group input:visible').count(), 8);
  for (const width of [320, 390, 768, 861, 1366]) {
    await page.setViewportSize({width, height: 820});
    const aligned = await page.evaluate(mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      return [...document.querySelectorAll('.ui-section-head:has(.ui-btn)')].map(head => {
        const title = head.querySelector('.ui-section-title').getBoundingClientRect();
        const button = head.querySelector('.ui-btn').getBoundingClientRect();
        return title.right < button.left && Math.abs(title.top + title.height / 2 - button.top - button.height / 2) < 1;
      });
    }, width <= 860);
    assert.deepEqual(aligned, [true, true, true]);
  }
  await page.locator('.ui-remove-field').first().click();
  assert.ok(await page.locator('.ui-remove-field').isHidden());
  assert.equal(await page.locator('.ui-repeatable-fields > button:focus').count(), 1);
  assert.equal(await page.locator('.ui-repeatable-fields .ui-section-title').textContent(), i18n.models.info);
  await page.evaluate(async () => {
    const ui = await import('/interface/components/index.js');
    const { openLogin } = await import('/interface/features/login.js');
    const { i18n } = await import('/interface/i18n/index.js');
    const host = document.getElementById('app');
    host.replaceChildren();
    const modal = ui.createNavigationModal({
      title: i18n.chat.systemSettings, background: host, renderContent() {},
      categories: [{ id: 'models', label: i18n.settings.models, icon: 'cpu' }],
    });
    modal.open();
    openLogin({ answer: async (id, value) => {
      window.loginAnswer = [id, value];
      window.notifyLogin({ type: 'notice', text: 'Requests on the Google AI Ultra plan follow ...' });
      window.notifyLogin({ type: 'prompt', label: 'Paste the code Anthropic shows after you sign in:', hint: 'code#state', secret: true });
    }, login: (_, __, signal, notify) => {
      if (window.loginAnswer) {
        window.previousNotice = window.notifyLogin;
        window.notifyLogin = notify;
        notify({ type: 'notice', url: 'https://example.org/verify', code: 'DEVICE-2' });
        return new Promise((_, reject) => { window.interruptLogin = reject; });
      }
      window.notifyLogin = notify;
      notify({ type: 'prompt', id: 'method', label: i18n.login.chooseMethod, choices: [
        { id: 'copy_code', label: 'Copy code login (headless)' },
        { id: 'browser', label: 'Browser login (default)' },
      ] });
      return new Promise((resolve, reject) => {
        window.interruptLogin = reject;
        signal.addEventListener('abort', resolve);
      });
    } }, modal, { id: 'example', name: 'Example' }, 'oauth');
    const body = document.querySelector('.ui-modal-subpage-body');
    body.append(ui.createSearchInput({ value: 'example' }).root);
    ui.setFormActions(body, { left: ui.createButton(i18n.custom.deleteProvider, {variant: 'destructive'}) });
  });
  for (const width of [320, 390, 768, 861, 1366]) {
    await page.setViewportSize({width, height: 820});
    const clipped = await page.evaluate(mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      return [...document.querySelectorAll('.ui-modal .ui-btn-label, .ui-search, .ui-topbar-end, .ui-form-actions')]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.className);
    }, width <= 860);
    assert.deepEqual(clipped, [], `width: ${width}`);
    await checkNeutralChoices();
  }
  const choices = page.locator('.ui-login-choice');
  assert.deepEqual(await choices.allTextContents(), [i18n.login.codeLogin, i18n.login.browser]);
  const retry = page.locator('.ui-modal-subpage .ui-retry');
  await page.evaluate(() => {
    window.oldChoice = document.querySelector('.ui-login-choice');
    window.interruptLogin();
  });
  await retry.waitFor({ state: 'visible' });
  assert.equal(await choices.count(), 0);
  await retry.click();
  await page.evaluate(() => window.oldChoice.click());
  assert.equal(await page.evaluate(() => window.loginAnswer), undefined);
  assert.equal(await choices.count(), 2);
  await choices.first().click();
  assert.deepEqual(await page.evaluate(() => window.loginAnswer), ['method', 'copy_code']);
  assert.ok(await page.getByText(i18n.login.googleDisclosure).isVisible());
  const code = page.getByPlaceholder(i18n.login.pasteCode);
  await code.fill('temporary');
  await page.evaluate(() => window.notifyLogin({ type: 'notice', url: 'https://example.org/verify', code: 'DEVICE-1' }));
  for (const device of ['DEVICE-1', 'DEVICE-2']) {
    assert.ok(await page.getByText(device).isVisible());
    assert.ok(await page.getByText(i18n.login.verify, { exact: true }).isVisible());
    assert.ok(await page.getByText(i18n.login.copy, { exact: true }).isVisible());
    await page.evaluate(() => window.interruptLogin());
    await retry.waitFor({ state: 'visible' });
    for (const text of [device, i18n.login.verify, i18n.login.copy, i18n.login.googleDisclosure]) {
      assert.equal(await page.getByText(text, { exact: true }).count(), 0);
    }
    if (device === 'DEVICE-1') {
      assert.equal(await code.inputValue(), '');
      await retry.click();
      await page.evaluate(() => window.previousNotice({ type: 'notice', code: 'EXPIRED' }));
      assert.equal(await page.getByText('EXPIRED').count(), 0);
      assert.equal(await code.count(), 0);
    }
  }

  // A connected provider uses the settings form rather than the sign-in stage.
  await page.reload();
  await page.evaluate(async () => {
    const ui = await import('/interface/components/index.js');
    const { openLogin } = await import('/interface/features/login.js');
    const host = document.getElementById('app');
    host.replaceChildren();
    const modal = ui.createNavigationModal({ title: 'Settings', background: host, renderContent() {},
      categories: [{ id: 'models', label: 'Models', icon: 'cpu' }] });
    modal.open();
    openLogin({
      login(_, __, signal, notify) {
        window.notifyLogin = notify;
        notify({ type: 'prompt', id: 'profile', label: 'Enter AWS profile name', secret: false });
        return new Promise((_, reject) => { window.interruptLogin = reject; });
      },
      async answer(id, value) { window.loginAnswer = [id, value]; },
    }, modal, { id: 'amazon-bedrock', name: 'AWS', connected: true }, 'apikey', '');
  });
  const field = page.locator('.ui-modal-subpage input');
  await field.fill('work');
  await field.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.loginAnswer), ['profile', 'work']);
  await page.evaluate(() => window.interruptLogin());
  await retry.waitFor({ state: 'visible' });
  assert.equal(await field.inputValue(), 'work');
  await retry.click();
  assert.equal(await field.inputValue(), 'work');
  await page.evaluate(() => window.notifyLogin({ type: 'prompt', id: 'key', label: 'API key', secret: true }));
  await field.fill('temporary');
  await page.evaluate(() => window.interruptLogin());
  await retry.waitFor({ state: 'visible' });
  assert.equal(await field.inputValue(), '');
  assert.ok(await field.isDisabled());
});
