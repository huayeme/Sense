/** @type {Record<string,string>} */
const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  tool: 'M14.7 6.3 18.4 2.6a5.8 5.8 0 0 0-7.3 7.3l-8.2 8.2a2.1 2.1 0 0 0 3 3l8.2-8.2a5.8 5.8 0 0 0 7.3-7.3l-3.7 3.7Z',
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  plus: 'M5 12h14M12 5v14',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  settings:
    '<path d="m10 3 .5-1h3l.5 2 2.4 1.1 2-.8 2 2.1-.9 2.1 1 2 1.5.5v3l-2 .6-.8 2.1.9 2-2.2 2-2-.9-2 .9-.6 1.3h-3l-.6-1.8-2.1-.9-2 .9-2-2.2.9-2-.9-2L2 13v-3l1.9-.5.9-2.1-.9-2 2.2-2 2 .9L10 3Z"/><circle cx="12" cy="12" r="3.4"/>',
  more: '<path stroke-width="3.2" d="M5 12h.01M12 12h.01M19 12h.01"/>',
  up: 'M12 20V4m-7 7 7-7 7 7',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  x: 'm6 6 12 12M6 18 18 6',
  light: 'M9 17h6m-5 4h4M9 17c0-4-4-4-4-8a7 7 0 0 1 14 0c0 4-4 4-4 8',
  check: 'm5 12 4 4L19 6',
  copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>',
  quote: 'M10 6H4v7h6v-3q0 7-5 8M20 6h-6v7h6v-3q0 7-5 8',
  edit: 'M4 20l1-5L17 3l4 4L9 19l-5 1Zm10-14 4 4',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9Z',
  chat: 'M20 14a4 4 0 0 1-4 4H9l-6 3V7a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4Z',
  layers: 'm12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  folder: 'M3 19V5q0-1 1-1h6l2 3h8q1 0 1 1v11q0 1-1 1H4q-1 0-1-1Z',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>',
  file: 'M14 3H5v18h14V8Zm0 0v5h5M9 12h6m-6 4h4',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M9 15h6"/>',
  wrap: 'M3 5h18M3 11h14a4 4 0 0 1 0 8h-6m3-3-3 3 3 3M3 19h3',
  photo:
    '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="M4 18l4-4 3 3 5-6 5 6"/>',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  source: 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
  terminal: 'M4 5l7 7-7 7m9-1h7',
  globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.3" ry="9.5"/><path d="M2.5 12h19"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
};
const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24">${paths[k][0] == '<' ? paths[k] : `<path d="${paths[k]}"/>`}</svg>`;
const esc = (v) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export { icon, esc };
/** @returns {any} */
export function $(selector) {
  const el = document.querySelector(selector);
  if (!el) throw new Error('Missing control: ' + selector);
  return el;
}

// 跳到设置项或脚注时标出落点。减少动态效果时只短暂保留底色，不渐变。
export function highlightTarget(target) {
  target.animate(
    { backgroundColor: ['var(--bg-selected)', 'transparent'] },
    { duration: 1000, easing: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'step-end' : 'ease-out' }
  );
}

export function saveState(message = '') {
  $('#save-state').textContent = message;
}
