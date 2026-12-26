import { $, icon, esc } from './common.js';
function markdownLink(href, body, title) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return body;
  }
  if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return body;
  const hint = title ? ` title="${esc(title)}"` : '';
  return `<a href="${esc(url.href)}"${hint} rel="noopener noreferrer" target="_blank">${body}</a>`;
}
// 优先使用围栏中标注的语言，未标注的片段才自动识别。
const autoLanguages = [
  ...new Set(['javascript', 'python', 'json', 'sql', 'bash', 'powershell', ...hljs.listLanguages()]),
];
// Parse math as tokens, never by replacing text inside rendered HTML or code.
function formula(text, display, raw = text) {
  try {
    return katex.renderToString(text, {
      displayMode: display,
      trust: false,
      throwOnError: true,
      maxExpand: 500,
      maxSize: 20,
      strict: 'ignore',
    });
  } catch {
    return `<code>${esc(raw)}</code>`;
  }
}
const mathTokens = /** @type {const} */ (['block', 'inline']).map((level) => ({
  name: 'math' + level,
  level,
  start(src) {
    return level === 'block' ? src.search(/(?:^|\n)(?:\$\$|\\\[)/) : src.search(/\$|\\[([]/);
  },
  tokenizer(src) {
    const display = src.startsWith('$$') || src.startsWith('\\[');
    if (!display && level === 'block') return;
    const pair = display
      ? src.startsWith('$$')
        ? '$$'
        : '\\]'
      : src.startsWith('\\(')
        ? '\\)'
        : src.startsWith('$')
          ? '$'
          : null;
    if (!pair) return;
    const n = pair.length;
    if (pair === '$' && /^\$\s/.test(src)) return;
    let end = src.indexOf(pair, n);
    while (end > 0 && src[end - 1] === '\\') end = src.indexOf(pair, end + n);
    if (end <= n) return;
    const text = src.slice(n, end),
      raw = src.slice(0, end + n);
    if (level === 'block' && !/^ *(?:\n|$)/.test(src.slice(raw.length))) return;
    if (pair === '$' && (/\s$|\n/.test(text) || /\d/.test(src[raw.length] || ''))) return;
    return { type: 'math' + level, raw, text, display };
  },
  renderer({ text, display, raw }) {
    return formula(text, display, raw);
  },
}));

function markdownCode({ text, lang = '' }, partial = false) {
  const hint = lang.trim().split(/\s+/)[0].toLowerCase();
  if (hint === 'math' || hint === 'latex' || hint === 'tex') return formula(text, true);
  const diagram = hint === 'mermaid';
  let language = hint,
    html = esc(text);
  try {
    if (hint && hljs.getLanguage(hint)) {
      html = hljs.highlight(text, { language: hint, ignoreIllegals: true }).value;
    } else if (!hint && !partial) {
      const result = hljs.highlightAuto(text, autoLanguages);
      language = result.language || '';
      html = result.value;
    }
  } catch {
    /* 无法高亮时保留原始文本。 */
  }
  const label = diagram
    ? 'Mermaid'
    : language === 'html'
      ? 'HTML'
      : language === 'xml'
        ? 'XML'
        : language && hljs.getLanguage(language)?.name;
  return `<div class="code-frame"${diagram ? ' data-diagram' : ''}>
    <div class="code-bar"><span class="clip">${esc(label && label !== 'Plain text' ? label : '纯文本')}</span>
      <button type="button" class="icon" data-act="wrap" title="关闭自动换行" aria-label="关闭自动换行" aria-pressed="true">${icon('wrap')}</button>
      ${actionButton('copy-code', '复制代码', 'copy')}
    </div>
    <pre><code>${html}</code></pre>
  </div>`;
}
export function renderMarkdown(source, index, partial = false) {
  const markdown = new marked.Marked({
    extensions: mathTokens,
    gfm: true,
    breaks: true,
    tokenizer: { html() {}, tag() {}, emStrong: markedCjkFriendly().tokenizer.emStrong },
    renderer: {
      code(token) {
        return markdownCode(token, partial);
      },
      html({ text }) {
        return esc(text);
      },
      link({ href, tokens, title }) {
        return markdownLink(href, this.parser.parseInline(tokens), title);
      },
      image: imageMarkup,
      table(token) {
        return `<div class="table-wrap">${marked.Renderer.prototype.table.call(this, token)}</div>`;
      },
    },
  });
  if (source.includes('[^'))
    markdown.use(
      markedFootnote({
        prefixId: `fn-${index}-`,
        description: '注释',
        backRefLabel: '返回引用处',
        refMarkers: true,
      })
    );
  try {
    return markdown.parse(source);
  } catch {
    return esc(source).replaceAll('\n', '<br>');
  }
}
function actionButton(act, label, symbol, extra = '') {
  return `<button type="button" class="icon ${extra}" data-act="${act}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`;
}
function setLabel(btn, label) {
  btn.title = label;
  btn.setAttribute('aria-label', label);
}
function tableText(table) {
  // KaTeX 的无障碍树与视觉排版表达同一公式，复制时只取一份 TeX 原文。
  const copy = table.cloneNode(true);
  for (const math of copy.querySelectorAll('.katex')) {
    const tex = math.querySelector('annotation[encoding="application/x-tex"]');
    if (tex) math.replaceWith(tex.textContent);
  }
  copy.querySelectorAll('.copy-table').forEach((btn) => btn.remove());
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  return [...copy.rows]
    .map((row) => [...row.cells].map((cell) => cell.textContent.replace(/[\r\n\t]+/g, ' ').trim()).join('\t'))
    .join('\n');
}
function setFold(frame, fold) {
  frame.classList.toggle('folded', fold);
  const btn = frame.querySelector('[data-act=fold]');
  btn.setAttribute('aria-expanded', String(!fold));
  btn.innerHTML = (fold ? `展开全部 ${frame.dataset.lines} 行` : '收起代码') + icon('down');
}
function measureCode(code) {
  const frame = code.closest('.code-frame');
  const height = code.getBoundingClientRect().height;
  if (!height) return;
  const lines = Math.round(height / parseFloat(getComputedStyle(code).lineHeight));
  let button = frame.querySelector('.fold-toggle');
  if (lines <= 14) {
    button?.remove();
    frame.classList.remove('folded');
    delete frame.dataset.lines;
    return;
  }
  if (!button)
    frame.insertAdjacentHTML('beforeend', '<button type="button" class="fold-toggle" data-act="fold"></button>');
  if (frame.dataset.lines !== String(lines)) {
    frame.dataset.lines = lines;
    setFold(frame, !frame.hasAttribute('data-expanded'));
  }
}
// 观察未裁切的代码，而不是折叠后的容器。字体加载、换行和侧栏调宽都会触发重新测量。
const codeSizes = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target.isConnected) measureCode(target);
});
export function enhanceMarkdown(root) {
  codeSizes.disconnect();
  diagramSizes.disconnect();
  for (const cell of root.querySelectorAll('.markdown thead th:last-child')) {
    cell.insertAdjacentHTML('beforeend', actionButton('copy-table', '复制表格', 'copy', 'copy-table'));
  }
  for (const frame of root.querySelectorAll('.markdown .code-frame')) {
    if (frame.hasAttribute('data-diagram')) {
      drawDiagram(frame);
      continue;
    }
    const code = frame.querySelector('pre > code');
    codeSizes.observe(code);
    measureCode(code);
  }
}
// Diagrams render in a sandbox with no external network access; no SVG markup enters the chat DOM.
let diagramReady;
function diagramSource(text) {
  diagramReady ??= new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:900px;height:600px;visibility:hidden';
    frame.onload = () => resolve(frame.contentWindow);
    frame.src = '/diagram.html';
    document.body.append(frame);
  });
  return diagramReady.then(
    (target) =>
      new Promise((resolve) => {
        const { port1, port2 } = new MessageChannel();
        const end = (svg) => {
          clearTimeout(timeout);
          port1.close();
          resolve(svg);
        };
        const timeout = setTimeout(() => end(null), 10000);
        port1.onmessage = (e) => end(e.data);
        target.postMessage(text, '*', [port2]);
      })
  );
}
async function diagramImage(text) {
  const svg = await diagramSource(text);
  if (!svg) return null;
  const image = new Image();
  image.alt = 'Mermaid 图表';
  image.className = 'diagram-image';
  image.tabIndex = 0;
  image.setAttribute('role', 'button');
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
// 宽屏使用原图。窄屏只调整横向流程图的显示方向，不修改源码；复杂图保留滚动。
const diagrams = new WeakMap();
async function fitDiagram(area) {
  const state = diagrams.get(area);
  const width = area.clientWidth;
  if (!width || !state) return;
  let image = state.original;
  if (width < image.naturalWidth * 0.875 && state.vertical) {
    state.alternate ??= diagramImage(state.vertical);
    const alt = await state.alternate;
    if (!area.isConnected || width !== area.clientWidth) return;
    if (alt && alt.naturalWidth < image.naturalWidth) image = alt;
  }

  image.style.width = Math.min(image.naturalWidth, Math.max(width, Math.ceil(image.naturalWidth * 0.875))) + 'px';
  if (area.firstChild !== image) area.replaceChildren(image);
}
// 图像高度会随布局变化；只响应可用宽度，在下一帧切换图片。
const diagramSizes = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const state = diagrams.get(target);
    if (!state || state.width === contentRect.width) continue;
    state.width = contentRect.width;
    if (state.width) requestAnimationFrame(() => fitDiagram(target));
  }
});
async function drawDiagram(frame) {
  const pre = frame.querySelector('pre'),
    bar = frame.querySelector('.code-bar');
  const text = pre.textContent,
    image = await diagramImage(text);
  if (!frame.isConnected) return;
  if (!image)
    return bar.insertAdjacentHTML('afterend', '<span class="diagram-note">图表未能渲染，已保留源码。</span>');
  frame.classList.add('diagram');
  pre.hidden = true;
  const area = document.createElement('div');
  area.className = 'diagram-scroll';
  const vertical = text.replace(
    /^(\s*(?:flowchart|graph)\s+)(LR|RL)\b/,
    (_, start, dir) => start + (dir === 'LR' ? 'TB' : 'BT')
  );
  diagrams.set(area, { original: image, vertical: vertical !== text ? vertical : null });
  area.append(image);
  frame.append(area);
  diagramSizes.observe(area);
  bar.querySelector('[data-act=wrap]').hidden = true;
  bar
    .querySelector('[data-act=copy-code]')
    .insertAdjacentHTML('beforebegin', actionButton('diagram', '查看源码', 'source'));
}

function imageMarkup({ text, href }) {
  const alt = esc(text || '图片');
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(href))
    return `<img class="zoomable" role="button" tabindex="0" alt="${alt}" src="${esc(href)}">`;
  let url;
  try {
    url = new URL(href);
  } catch {
    return alt;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return markdownLink(href, alt);
  return `<button type="button" class="image-link" data-act="load-image" data-src="${esc(url.href)}" data-alt="${alt}" title="${alt}">${icon('photo')}<span>加载图片</span><small>${esc(url.host)}</small></button>`;
}
function loadImage(btn) {
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.className = 'zoomable';
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.alt = btn.dataset.alt;
  btn.disabled = true;
  btn.querySelector('span').textContent = '加载中…';
  img.onload = () => btn.replaceWith(img);
  img.onerror = () => {
    btn.disabled = false;
    btn.querySelector('span').textContent = '加载失败，重试';
  };
  img.src = btn.dataset.src;
}
function initViewer() {
  const viewer = $('#image-view'),
    stage = viewer.querySelector('.image-stage'),
    zoom = $('#zoom');
  function sizeImage(x = 0.5, y = 0.5) {
    const img = stage.firstElementChild;
    if (!viewer.open || !img?.naturalWidth) return;
    const large = viewer.classList.contains('full');
    const fit = Math.min((stage.clientWidth - 32) / img.naturalWidth, stage.clientHeight / img.naturalHeight, 1);
    const scale = large ? Math.max(1, fit * 2) : fit;
    img.style.width = `${img.naturalWidth * scale}px`;
    zoom.textContent = `${large ? '已放大' : '适应窗口'} · ${Math.round(scale * 100)}%`;
    zoom.setAttribute('aria-pressed', String(large));
    zoom.title = large ? '适应窗口' : '放大图片';
    stage.scrollLeft = img.width * x - stage.clientWidth / 2;
    stage.scrollTop = img.height * y - stage.clientHeight / 2;
  }
  function viewImage(img) {
    const copy = new Image();
    copy.alt = img.alt;
    copy.referrerPolicy = 'no-referrer';
    if (img.classList.contains('diagram-image')) copy.className = 'diagram-sheet';
    copy.onload = () => sizeImage();
    copy.src = img.src;
    stage.replaceChildren(copy);
    viewer.showModal();
    sizeImage();
  }
  viewer.onclick = (e) => {
    const img = stage.firstElementChild;
    if (e.target !== zoom && e.target !== img) return viewer.close();
    viewer.classList.toggle('full');
    if (e.target === img) sizeImage(e.offsetX / img.width, e.offsetY / img.height);
    else sizeImage();
  };
  new ResizeObserver(() => sizeImage()).observe(stage);
  viewer.onclose = () => {
    stage.replaceChildren();
    viewer.classList.remove('full');
  };
  viewer.querySelector('.icon').innerHTML = icon('x');
  $('#stream').addEventListener('keydown', (e) => {
    if (e.target.matches('.zoomable,.diagram-image') && ['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      e.target.click();
    }
  });
  return viewImage;
}
let viewImage;
export function setupMarkdown() {
  viewImage = initViewer();
}
export function markdownAction(e) {
  const el = e.target.closest('.markdown');
  if (!el) return false;
  const ref = e.target.closest('a[href^="#"]');
  if (ref) {
    e.preventDefault();
    const target = document.getElementById(ref.getAttribute('href').slice(1));
    if (target && el.contains(target)) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      if (!matchMedia('(prefers-reduced-motion:reduce)').matches)
        target.animate([{ background: '#e0eee5' }, { background: 'transparent' }], 900);
    }
    return true;
  }
  if (e.target.matches('.zoomable,.diagram-image')) {
    e.preventDefault();
    viewImage(e.target);
    return true;
  }
  const btn = e.target.closest('[data-act]');
  if (!btn) return false;
  e.preventDefault();
  const frame = btn.closest('.code-frame');
  switch (btn.dataset.act) {
    case 'copy-code': {
      const code = frame.querySelector('pre code');
      copyFeedback(btn, code.textContent, code);
      break;
    }
    case 'load-image':
      loadImage(btn);
      break;
    case 'copy-table': {
      const table = btn.closest('table');
      copyFeedback(btn, tableText(table), table);
      break;
    }
    case 'wrap': {
      const nowrap = frame.classList.toggle('nowrap');
      btn.setAttribute('aria-pressed', String(!nowrap));
      setLabel(btn, nowrap ? '开启自动换行' : '关闭自动换行');
      break;
    }
    case 'fold': {
      const fold = !frame.classList.contains('folded');
      frame.toggleAttribute('data-expanded', !fold);
      setFold(frame, fold);
      if (fold && frame.getBoundingClientRect().top < $('#timeline').getBoundingClientRect().top)
        frame.scrollIntoView({ block: 'start' });
      break;
    }
    case 'diagram': {
      const pic = frame.querySelector('.diagram-scroll'),
        pre = frame.querySelector('pre');
      pic.hidden = !pic.hidden;
      pre.hidden = !pic.hidden;
      frame.querySelector('[data-act=wrap]').hidden = pre.hidden;
      setLabel(btn, pic.hidden ? '显示图表' : '查看源码');
      btn.innerHTML = icon(pic.hidden ? 'photo' : 'source');
      break;
    }
    default:
      return false;
  }
  return true;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  // 局域网 HTTP 没有 Clipboard API。用临时文本框只复制原文，不带高亮和语言栏。
  const field = document.createElement('textarea'),
    previous = document.activeElement;
  field.readOnly = true;
  field.value = text;
  field.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none;font-size:16px';
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}
export async function copyFeedback(btn, text, source) {
  const title = { 'copy-code': '复制代码', 'copy-table': '复制表格' }[btn.dataset.act] || '复制';
  const copied = await copyText(text);
  if (!btn.isConnected) return;
  clearTimeout(btn.resetCopy);
  if (!copied) {
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }
  const feedback = copied ? '已复制' : '请手动复制所选内容';
  btn.toggleAttribute('data-copied', copied);
  btn.innerHTML = icon(copied ? 'check' : 'copy');
  btn.title = feedback;
  btn.setAttribute('aria-label', feedback);
  btn.resetCopy = setTimeout(() => {
    btn.removeAttribute('data-copied');
    btn.innerHTML = icon('copy');
    btn.title = title;
    btn.setAttribute('aria-label', title);
  }, 1500);
}
