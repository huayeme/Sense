import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoundaries } from './boundaries.mjs';

const check = (layout, page = '') => checkBoundaries(page, layout, '.ui-btn { color:red } @media (width<600px) { .split { gap:4px } }');

test('页面可排列命名容器并按宽度重排', () => {
  check('.stack > .slot { flex:1 } @container workspace (width<560px) { .stack, #rail:not(.open) { display:grid } }');
});

test('布局不能修改控件、文字或交互状态', () => {
  for (const selector of ['.row .ui-btn', '.pv-card', '.t-label', '.row > input', '.row:hover', '.row > *', '.split']) {
    assert.throws(() => check(`${selector} { width:100% }`), /布局/, selector);
  }
});

test('响应式布局也不能写外观或覆盖主题变量', () => {
  for (const key of ['background', 'color', 'border', 'font-size', 'opacity', '--accent']) {
    assert.throws(() => check(`@media (width<560px) { .slot { gap:8px; ${key}:initial } }`), /外观/, key);
  }
  assert.throws(() => check('.slot { color:red; & .item { gap:8px } }'), /嵌套/);
});

test('页面不能旁路样式表', () => {
  for (const page of ['<style></style>', '<span style="">', 'control.style.width = "1px"', `field.setAttribute('style', css)`]) {
    assert.throws(() => check('', page), /样式/);
  }
});
