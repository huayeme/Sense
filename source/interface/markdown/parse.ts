import { i18n } from '../i18n/index.ts';

const labels = i18n.markdown;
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

let autoLanguages: string[] | undefined;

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
      autoLanguages ??= [...new Set(['javascript', 'python', 'json', 'sql', 'bash', 'powershell', ...hljs.listLanguages()])];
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
  const caption = label && label !== 'Plain text' ? label : labels.plain;
  return `<pre data-language="${esc(caption)}"${diagram ? ' data-diagram' : ''}><code>${html}</code></pre>`;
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
export function tableText(table: HTMLTableElement) {
  const copy = table.cloneNode(true) as HTMLTableElement;
  for (const math of copy.querySelectorAll('.katex')) {
    const tex = math.querySelector('annotation[encoding="application/x-tex"]');
    if (tex) math.replaceWith(tex.textContent);
  }
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  return [...copy.rows]
    .map((row) => [...row.cells].map((cell) => cell.textContent.replace(/[\r\n\t]+/g, ' ').trim()).join('\t'))
    .join('\n');
}
function imageMarkup({ text, href }: {text: string; href: string}) {
  const alt = esc(text || i18n.settings.image);
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(href))
    return `<span data-src="${esc(href)}" data-alt="${alt}"></span>`;
  let url;
  try {
    url = new URL(href);
  } catch {
    return alt;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return markdownLink(href, alt);
  return `<span data-act="load-image" data-src="${esc(url.href)}" data-alt="${alt}"></span>`;
}
