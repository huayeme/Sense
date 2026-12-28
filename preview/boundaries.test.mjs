import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoundaries } from './boundaries.mjs';

const check = (layout, page = '') => checkBoundaries(page, layout, '.ui-btn { color:red } @media (width<600px) { .split { gap:4px } }');

test('named layout slots support responsive positioning', () => {
  check('.stack > .slot { flex:1 } @container workspace (width<560px) { .stack, #rail:not(.open) { display:grid } }');
});

test('layout selectors cannot target controls, typography or interaction states', () => {
  for (const selector of ['.row .ui-btn', '.pv-card', '.t-label', '.row > input', '.row:hover', '.row > *', '.split']) {
    assert.throws(() => check(`${selector} { width:100% }`), /Layout/, selector);
  }
});

test('responsive layout rules cannot override visuals or theme tokens', () => {
  for (const key of ['background', 'color', 'border', 'font-size', 'opacity', '--accent']) {
    assert.throws(() => check(`@media (width<560px) { .slot { gap:8px; ${key}:initial } }`), /visual properties/, key);
  }
  assert.throws(() => check('.slot { color:red; & .item { gap:8px } }'), /Nested/);
});

test('pages cannot bypass the shared stylesheet', () => {
  for (const page of ['<style></style>', '<span style="">', 'control.style.width = "1px"', `field.setAttribute('style', css)`]) {
    assert.throws(() => check('', page), /styles/);
  }
});

test('icon size has a single source, independent of provider logos', () => {
  const tokens = ':root { --icon-size:1rem; --provider-icon-size:24px }';
  checkBoundaries('', '', tokens + '.ui-icon { width:var(--icon-size) }');
  assert.throws(() => checkBoundaries('', '', tokens + '[data-mobile] .ui-btn { --icon-size:20px }'), /icon size/);
});
