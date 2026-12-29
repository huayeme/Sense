import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAssets } from '../source/backend/assets.ts';
import { i18n } from '../source/interface/i18n/index.ts';

function luminance(rgb) {
  const channels = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(rgb);
  assert.ok(channels, `Expected opaque button color: ${rgb}`);
  const [r, g, b] = channels.slice(1).map(n => Number(n) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

test('shared controls and global search are independent of the page and viewport', {
  skip: !process.env.CHROMIUM_PATH,
}, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const { serve } = createAssets({});
  const server = createServer((req, res) => {
    if (req.url !== '/frontend/main.js') return serve(req.url, res);
    res.setHeader('Content-Type', 'text/javascript');
    res.end('');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  for (const width of [320, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/interface/login`);
    const mobile = width === 320;
    const height = mobile ? 36 : 32;
    const dimensions = await page.evaluate(async mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      const ui = await import('/interface/components/index.js');
      const panel = document.createElement('div');
      panel.style.cssText = 'display:grid;gap:6px;width:260px';
      const choice = { value: 'a', options: [{ value: 'a', label: 'A' }] };
      const search = ui.createSearchInput({ value: 'abc', filter: ui.createIconButton('sliders', { label: 'Filter' }) });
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
      const clear = search.root.querySelector('.ui-search-clear').getBoundingClientRect();
      const filter = search.root.querySelector('.ui-search-filter').getBoundingClientRect();
      const colors = [controls.primary, controls.access].map(button => {
        const { color, backgroundColor } = getComputedStyle(button);
        return [button.textContent, color, backgroundColor];
      });
      panel.remove();
      return { heights, actions, colors, separate: clear.right <= filter.left };
    }, mobile);
    for (const [name, actual] of Object.entries(dimensions.heights)) assert.equal(actual, height, `${name} at ${width}`);
    assert.deepEqual(dimensions.actions, Array(3).fill([height, height, 0, 0]));
    assert.ok(dimensions.separate);
    for (const [label, color, background] of dimensions.colors) {
      const fg = luminance(color), bg = luminance(background);
      const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
      assert.ok(ratio >= 4.5, `${label} contrast ${ratio} at ${width}`);
    }
    await page.evaluate(async mobile => {
      document.documentElement.toggleAttribute('data-mobile', mobile);
      const ui = await import('/interface/components/index.js');
      const { createComposer } = await import('/interface/components/composer.js');
      const { mountSearch } = await import('/interface/features/search.js');
      const host = document.getElementById('app');
      const sessions = [{ title: 'Archive', archived: true, turns: [{ question: 'Question', answer: 'Reply' }] }];
      window.search = mountSearch({ mobile, side: { hidden: true }, sidebar: { close() {} }, chatBody: host,
        workspaces: { current: { sessions } }, sessionMeta: () => '', selectSession: item => window.selected = item.title,
        settings: { openSettingsCategory: id => { window.selected = id; return true; }, revealSetting() {} } });
      window.sent = [];
      const composer = createComposer({ dropTarget: host, attachments: ui.createAttachmentBar(), empty: true,
        onDraft() {}, onSend: text => window.sent.push(text) });
      composer.setModel({ label: 'A', choice: { value: 'a', label: 'A' } });
      host.append(composer.root);
    }, width < 860);
    for (const [query, expected] of [['Archive', 'Archive'], ['Reply', 'Archive'], [i18n.settings.greeting, 'appearance']]) {
      await page.evaluate(() => { window.selected = null; window.search(); });
      await page.getByPlaceholder(i18n.search.globalPlaceholder).fill(query);
      await page.locator('.ui-search-results [role=option]').first().click();
      assert.equal(await page.evaluate(() => window.selected), expected);
    }
    const input = page.locator('.ui-message-input');
    await input.fill('text');
    await input.press('Shift+Enter');
    assert.equal(await input.inputValue(), 'text\n');
    await input.press('Enter');
    await input.press('NumpadEnter');
    const native = await input.evaluate(node => {
      const enter = options => node.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', cancelable: true, ...options,
      }));
      const results = [enter({ code: '' }), enter({ isComposing: true }), enter({ keyCode: 229 })];
      Object.defineProperty(navigator, 'virtualKeyboard', { value: { boundingRect: { height: 240 } } });
      return [...results, enter({})];
    });
    assert.deepEqual(native, [true, true, true, true]);
    assert.deepEqual(await page.evaluate(() => window.sent), ['text', 'text']);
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
        ui.openPopoverMenu({ trigger, searchable: true, groups: [{ items: [{ value: '1', label: 'GPT-5.4 mini' }] }] });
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
      ui.setFormActions(body, { submit: save });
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
    const hints = await page.evaluate(async mobile => {
      const { createSettings } = await import('/interface/features/settings.js');
      const catalog = { status: 'ready', providers: [] };
      const { settingsModal, composerModel } = createSettings({
        app: document.getElementById('app'), mobile, catalog,
        actions: { enabledModels: p => p.models.filter(m => m.enabled) },
        preferences: { profile: { displayName: 'User' }, appearance: { theme: 'light', tools: 'expanded' } },
        workspaces: { current: { name: 'Workspace' } },
      });
      settingsModal.open();
      const hints = [composerModel().hint];
      const provider = { connected: true, models: [] };
      catalog.providers.push(provider);
      hints.push(composerModel().hint);
      provider.models.push({ enabled: false, selected: false });
      hints.push(composerModel().hint);
      provider.models[0].selected = true;
      return [...hints, composerModel().hint];
    }, width < 860);
    assert.deepEqual(hints, [i18n.errors.noModel, i18n.custom.noModels, i18n.errors.noEnabledModel,
      i18n.errors.enabledModelsUnavailable]);
    const rail = page.locator('.ui-settings-nav');
    const items = rail.locator('.ui-nav-item');
    const labels = i18n.settings;
    assert.equal(await rail.locator(':scope > *').count(), 7);
    assert.deepEqual((await items.allTextContents()).slice(1), [labels.appearance, labels.models,
      labels.workspace, labels.privacy, i18n.security.title, labels.advanced]);
    assert.deepEqual(await rail.locator('[data-group-start]').allTextContents(), [labels.appearance, labels.privacy]);
    await page.locator('.ui-modal-rail input').fill(labels.toolDetails);
    assert.deepEqual(await items.allTextContents(), [labels.appearance]);
    assert.equal(await rail.locator('[data-group-start]').count(), 0);
    await items.click();
    await page.locator('.ui-settings-content .ui-row-label').filter({ hasText: labels.toolDetails }).waitFor();
    assert.equal(await page.locator('.ui-settings-content .ui-section-title').count(), 0);
    await page.close();
  }
});
