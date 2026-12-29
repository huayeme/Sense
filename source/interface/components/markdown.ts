import { ICONS } from '../icons/index.ts';
import { i18n } from '../i18n/index.ts';
import { createButton, createIconButton, el } from './index.ts';

const labels = i18n.markdown;
const icon = (name: string) => ICONS[name];
const esc = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function markdownLink(href: string, body: string, title?: string | null) {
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

const autoLanguages = [
  ...new Set(['javascript', 'python', 'json', 'sql', 'bash', 'powershell', ...hljs.listLanguages()]),
];

function formula(text: string, display: boolean, raw = text) {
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
const mathTokens = ['block', 'inline'].map((level) => ({
  name: 'math' + level,
  level,
  start(src: string) {
    return level === 'block' ? src.search(/(?:^|\n)(?:\$\$|\\\[)/) : src.search(/\$|\\[([]/);
  },
  tokenizer(src: string) {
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
  renderer({ text, display, raw }: {text: string; display: boolean; raw: string}) {
    return formula(text, display, raw);
  },
}));

function markdownCode({ text, lang = '' }: {text: string; lang?: string}, partial = false) {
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
  } catch {}
  const label = diagram
    ? 'Mermaid'
    : language === 'html'
      ? 'HTML'
      : language === 'xml'
        ? 'XML'
        : language && hljs.getLanguage(language)?.name;
  return `<div class="code-frame"${diagram ? ' data-diagram' : ''}>
    <div class="code-bar"><span class="clip">${esc(label && label !== 'Plain text' ? label : labels.plain)}</span>
      <button type="button" class="ui-icon-btn" data-act="wrap" title="${labels.nowrap}" aria-label="${labels.nowrap}" aria-pressed="true">${icon('wrap')}</button>
      ${actionButton('copy-code', i18n.chat.copyCode, 'copy')}
    </div>
    <pre><code>${html}</code></pre>
  </div>`;
}
export function renderMarkdown(source: string, index: number, partial = false) {
  const markdown = new marked.Marked({
    extensions: mathTokens,
    gfm: true,
    breaks: true,
    tokenizer: { html() {}, tag() {}, emStrong: markedCjkFriendly().tokenizer.emStrong },
    renderer: {
      code(token: Parameters<typeof markdownCode>[0]) {
        return markdownCode(token, partial);
      },
      html({ text }: {text: string}) {
        return esc(text);
      },
      link({ href, tokens, title }: {href: string; tokens: unknown[]; title?: string | null}) {
        return markdownLink(href, this.parser.parseInline(tokens), title);
      },
      image: imageMarkup,
      table(token: object) {
        return `<div class="table-wrap">${marked.Renderer.prototype.table.call(this, token)}</div>`;
      },
    },
  });
  if (source.includes('[^'))
    markdown.use(
      markedFootnote({
        prefixId: `fn-${index}-`,
        description: labels.notes,
        backRefLabel: labels.back,
        refMarkers: true,
      })
    );
  try {
    return markdown.parse(source);
  } catch {
    return esc(source).replaceAll('\n', '<br>');
  }
}
function actionButton(act: string, label: string, symbol: string, extra = '') {
  return `<button type="button" class="ui-icon-btn ${extra}" data-act="${act}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`;
}
function setLabel(btn: HTMLButtonElement, label: string) {
  btn.title = label;
  btn.setAttribute('aria-label', label);
}
function tableText(table: HTMLTableElement) {

  const copy = table.cloneNode(true) as HTMLTableElement;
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
function setFold(frame: HTMLElement, fold: boolean) {
  frame.classList.toggle('folded', fold);
  const btn = frame.querySelector('[data-act=fold]')!;
  btn.setAttribute('aria-expanded', String(!fold));
  btn.innerHTML = (fold ? labels.expand(Number(frame.dataset.lines)) : labels.collapse) + icon('chevronDown');
}
function measureCode(code: Element) {
  const frame = code.closest<HTMLElement>('.code-frame')!;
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
    frame.insertAdjacentHTML('beforeend', '<button type="button" class="fold-toggle ui-btn" data-act="fold"></button>');
  if (frame.dataset.lines !== String(lines)) {
    frame.dataset.lines = String(lines);
    setFold(frame, !frame.hasAttribute('data-expanded'));
  }
}

const codeSizes = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target.isConnected) measureCode(target);
});
export function enhanceMarkdown(root: HTMLElement) {
  codeSizes.disconnect();
  diagramSizes.disconnect();
  for (const cell of root.querySelectorAll('.markdown thead th:last-child')) {
    if (!cell.querySelector('.copy-table')) cell.insertAdjacentHTML('beforeend', actionButton('copy-table', labels.copyTable, 'copy', 'copy-table'));
  }
  for (const frame of root.querySelectorAll('.markdown .code-frame')) {
    if (frame.hasAttribute('data-diagram')) {
      const area = frame.querySelector('.diagram-scroll');
      if (area) diagramSizes.observe(area);
      else if (!frame.hasAttribute('data-drawn')) drawDiagram(frame);
      continue;
    }
    const code = frame.querySelector('pre > code')!;
    codeSizes.observe(code);
    measureCode(code);
  }
}

let diagramReady: Promise<Window> | undefined;
function diagramSource(text: string) {
  diagramReady ??= new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:900px;height:600px;visibility:hidden';
    frame.onload = () => resolve(frame.contentWindow!);
    frame.src = new URL('./diagram.html', import.meta.url).href;
    document.body.append(frame);
  });
  return diagramReady.then(
    (target) =>
      new Promise<string | null>((resolve) => {
        const { port1, port2 } = new MessageChannel();
        const end = (svg: string | null) => {
          clearTimeout(timeout);
          port1.close();
          resolve(svg);
        };
        const timeout = setTimeout(() => end(null), 10000);
        port1.onmessage = (e: MessageEvent<unknown>) => end(typeof e.data === 'string' ? e.data : null);
        target.postMessage(text, '*', [port2]);
      })
  );
}
async function diagramImage(text: string) {
  const svg = await diagramSource(text);
  if (!svg) return null;
  const image = new Image();
  image.alt = labels.diagram;
  image.className = 'diagram-image ui-image-trigger';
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

const diagrams = new WeakMap<Element, {
  original: HTMLImageElement; vertical: string | null; alternate?: ReturnType<typeof diagramImage>; width?: number;
}>();
async function fitDiagram(area: Element) {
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

const diagramSizes = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const state = diagrams.get(target);
    if (!state || state.width === contentRect.width) continue;
    state.width = contentRect.width;
    if (state.width) requestAnimationFrame(() => fitDiagram(target));
  }
});
async function drawDiagram(frame: Element) {
  frame.setAttribute('data-drawn', '');
  const pre = frame.querySelector('pre')!,
    bar = frame.querySelector('.code-bar')!;
  const text = pre.textContent,
    image = await diagramImage(text);
  if (!frame.isConnected) return frame.removeAttribute('data-drawn');
  if (!image)
    return bar.insertAdjacentHTML('afterend', `<span class="diagram-note">${labels.diagramFailed}</span>`);
  frame.classList.add('diagram');
  pre.hidden = true;
  const area = document.createElement('div');
  area.className = 'diagram-scroll';
  const vertical = text.replace(
    /^(\s*(?:flowchart|graph)\s+)(LR|RL)\b/,
    (_, start: string, dir: string) => start + (dir === 'LR' ? 'TB' : 'BT')
  );
  diagrams.set(area, { original: image, vertical: vertical !== text ? vertical : null });
  area.append(image);
  frame.append(area);
  diagramSizes.observe(area);
  bar.querySelector<HTMLElement>('[data-act=wrap]')!.hidden = true;
  bar
    .querySelector('[data-act=copy-code]')!
    .insertAdjacentHTML('beforebegin', actionButton('diagram', labels.source, 'code'));
}

function imageMarkup({ text, href }: {text: string; href: string}) {
  const alt = esc(text || i18n.settings.image);
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(href))
    return `<img class="zoomable ui-image-trigger" role="button" tabindex="0" alt="${alt}" src="${esc(href)}">`;
  let url;
  try {
    url = new URL(href);
  } catch {
    return alt;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return markdownLink(href, alt);
  return `<button type="button" class="image-link ui-btn" data-act="load-image" data-src="${esc(url.href)}" data-alt="${alt}" title="${alt}">${icon('image')}<span class="ui-btn-label">${labels.loadImage}</span><small>${esc(url.host)}</small></button>`;
}
function loadImage(btn: HTMLButtonElement) {
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.className = 'zoomable ui-image-trigger';
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.alt = btn.dataset.alt ?? '';
  btn.disabled = true;
  btn.querySelector('span')!.textContent = labels.loading;
  img.onload = () => btn.replaceWith(img);
  img.onerror = () => {
    btn.disabled = false;
    btn.querySelector('span')!.textContent = labels.retry;
  };
  img.src = btn.dataset.src!;
}
function initViewer(root: HTMLElement) {
  const viewer = document.createElement('dialog');
  viewer.id = 'image-view';
  viewer.ariaLabel = labels.viewer;
  const toolbar = el('div', 'ui-media-tools ui-media-surface');
  const zoom = createButton('', { variant: 'plain' });
  zoom.setAttribute('aria-pressed', 'false');
  const close = createIconButton('close', { label: i18n.ui.closeImage });
  close.autofocus = true;
  const stage = el('div', 'image-stage');
  const viewport = el('div', 'image-viewport');
  const tools = el('div', 'ui-media-tools ui-media-surface');
  tools.append(close);
  toolbar.append(zoom);
  viewport.append(stage, tools);
  viewer.append(toolbar, viewport);
  document.body.append(viewer);
  function sizeImage(x = 0.5, y = 0.5) {
    const img = stage.querySelector('img');
    if (!viewer.open || !img?.naturalWidth) return;
    const large = viewer.classList.contains('full');
    const fit = Math.min((stage.clientWidth - 32) / img.naturalWidth, stage.clientHeight / img.naturalHeight, 1);
    const scale = large ? Math.max(1, fit * 2) : fit;
    img.style.width = `${img.naturalWidth * scale}px`;
    // A centered image has equal margins; a zoomed image fills the scrollport.
    viewport.style.setProperty('--image-top', `${Math.max(0, (stage.clientHeight - img.height) / 2)}px`);
    viewport.style.setProperty('--image-right', `${Math.max(0, (stage.clientWidth - img.width) / 2)}px`);
    zoom.textContent = i18n.ui.withMeta(large ? labels.zoomed : labels.fit, `${Math.round(scale * 100)}%`);
    zoom.setAttribute('aria-pressed', String(large));
    zoom.title = large ? labels.fit : labels.zoom;
    stage.scrollLeft = img.width * x - stage.clientWidth / 2;
    stage.scrollTop = img.height * y - stage.clientHeight / 2;
  }
  function viewImage(img: HTMLImageElement) {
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
    const img = stage.querySelector('img');
    if (e.target !== zoom && e.target !== img) return viewer.close();
    viewer.classList.toggle('full');
    if (img && e.target === img) sizeImage(e.offsetX / img.width, e.offsetY / img.height);
    else sizeImage();
  };
  new ResizeObserver(() => sizeImage()).observe(stage);
  viewer.onclose = () => {
    stage.replaceChildren();
    viewer.classList.remove('full');
  };
  root.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.matches('.zoomable,.diagram-image') && ['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      e.target.click();
    }
  });
  return viewImage;
}
export function setupMarkdown(root: HTMLElement) {
  const viewImage = initViewer(root);
  root.addEventListener('click', e => markdownAction(e, viewImage));
}
function markdownAction(e: MouseEvent, viewImage: (img: HTMLImageElement) => void) {
  if (!(e.target instanceof Element)) return false;
  const el = e.target.closest('.markdown');
  if (!el) return false;
  const ref = e.target.closest('a[href^="#"]');
  if (ref) {
    e.preventDefault();
    const target = document.getElementById(ref.getAttribute('href')!.slice(1));
    if (target && el.contains(target)) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      target.animate({ backgroundColor: ['var(--bg-item-selected)', 'transparent'] }, {
        duration: 1000, easing: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'step-end' : 'ease-out',
      });
    }
    return true;
  }
  if (e.target instanceof HTMLImageElement && e.target.matches('.zoomable,.diagram-image')) {
    e.preventDefault();
    viewImage(e.target);
    return true;
  }
  const btn = e.target.closest<HTMLButtonElement>('[data-act]');
  if (!btn) return false;
  e.preventDefault();
  const frame = btn.closest<HTMLElement>('.code-frame')!;
  switch (btn.dataset.act) {
    case 'copy-code': {
      const code = frame.querySelector('pre code')!;
      copyFeedback(btn, code.textContent, code);
      break;
    }
    case 'load-image':
      loadImage(btn);
      break;
    case 'copy-table': {
      const table = btn.closest('table')!;
      copyFeedback(btn, tableText(table), table);
      break;
    }
    case 'wrap': {
      const nowrap = frame.classList.toggle('nowrap');
      btn.setAttribute('aria-pressed', String(!nowrap));
      setLabel(btn, nowrap ? labels.wrap : labels.nowrap);
      break;
    }
    case 'fold': {
      const fold = !frame.classList.contains('folded');
      frame.toggleAttribute('data-expanded', !fold);
      setFold(frame, fold);
      if (fold && frame.getBoundingClientRect().top < (e.currentTarget as HTMLElement).getBoundingClientRect().top)
        frame.scrollIntoView({ block: 'start' });
      break;
    }
    case 'diagram': {
      const pic = frame.querySelector<HTMLElement>('.diagram-scroll')!,
        pre = frame.querySelector('pre')!;
      pic.hidden = !pic.hidden;
      pre.hidden = !pic.hidden;
      frame.querySelector<HTMLElement>('[data-act=wrap]')!.hidden = pre.hidden;
      setLabel(btn, pic.hidden ? labels.showDiagram : labels.source);
      btn.innerHTML = icon(pic.hidden ? 'image' : 'code');
      break;
    }
    default:
      return false;
  }
  return true;
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }

  const field = el('textarea', 'ui-clipboard-field'),
    previous = document.activeElement;
  field.readOnly = true;
  field.value = text;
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
async function copyFeedback(btn: HTMLButtonElement & {resetCopy?: ReturnType<typeof setTimeout>}, text: string, source: Element) {
  const title = btn.dataset.act === 'copy-code' ? i18n.chat.copyCode : labels.copyTable;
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
  const feedback = copied ? labels.copied : labels.manualCopy;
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
