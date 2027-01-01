import type { ServerResponse } from 'node:http';
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json } from './http.ts';

export function contentPolicy(markdown = false) {
  const images = markdown ? "'self' data: blob: https:" : "'self' data: blob:";
  return `default-src 'self'; connect-src 'self'; img-src ${images}; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`;
}

const types: Record<string, string> = { svg: 'image/svg+xml', html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const publicFiles = new Set([
  '/sense.svg',
  '/frontend/main.js', '/frontend/access.js', '/frontend/session.js',
  '/interface/index.js', '/interface/access.js', '/interface/preferences.js',
  '/interface/atoms/icon-shape.js', '/interface/atoms/icons.css',
  '/interface/atoms/typography.js', '/interface/atoms/typography.css',
  '/interface/components/index.js', '/interface/icons/index.js', '/interface/icons/desk.js',
  '/interface/i18n/index.js', '/interface/i18n/zh-CN.js',
]);

const uiPath = /^\/(?:interface|frontend)\/(?:[\w-]+\/)*[\w-]+\.(?:js|css|woff2)$/;
const providerIcon = /^\/interface\/icons\/providers\/[a-z0-9-]+\.svg$/;
const katex = new URL('../../vendor/katex/dist/', import.meta.url);
const diagramPage = '/interface/components/diagram.html';
const diagramScript = '/interface/components/diagram.js';

async function readUiAsset(path: string) {
  const requested = fileURLToPath(new URL('..' + path, import.meta.url));
  try {
    const file = await realpath(requested);
    if (relative(requested, file)) return null;
    return await readFile(file);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR') return null;
    throw error;
  }
}

// The authenticated site serves TypeScript directly. Bundle the React entry and its
// CSS modules together once, without running a dev server or writing public files.
async function buildSettings() {
  const { build } = await import('vite');
  const built = await build({
    configFile: false, logLevel: 'error', publicDir: false, envFile: false,
    root: fileURLToPath(new URL('../interface/', import.meta.url)),
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: 'mobile/settings.tsx', formats: ['es'] } },
  });
  const bundle = Array.isArray(built) ? built[0] : built;
  if (!('output' in bundle)) throw new Error('Unexpected settings watcher');
  const js = bundle.output.find(file => file.type === 'chunk' && file.isEntry);
  const css = bundle.output.find(file => file.fileName.endsWith('.css'));
  if (js?.type !== 'chunk' || css?.type !== 'asset') throw new Error('Incomplete settings bundle');
  return { js: js.code, css: css.source };
}
let settings: ReturnType<typeof buildSettings> | undefined;

async function readAsset(path: string) {
  if (path === '/interface/mobile/settings.js' || path === '/interface/mobile/settings.css') {
    settings ??= buildSettings().catch(error => { settings = undefined; throw error; });
    return (await settings)[path.endsWith('.js') ? 'js' : 'css'];
  }
  if (path === diagramScript || (!uiPath.test(path) && !providerIcon.test(path))) return null;
  const file = await readUiAsset(path);
  if (file || !path.endsWith('.js')) return file;
  const source = path.slice(0, -3) + '.ts';
  const bytes = await readUiAsset(source);
  if (!bytes) return null;
  return ts.transpileModule(bytes.toString(), {
    fileName: source,
    compilerOptions: { target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.ESNext, rewriteRelativeImportExtensions: true },
  }).outputText;
}

async function serveDiagram(res: ServerResponse) {
  const [mermaid, renderer] = await Promise.all([
    readFile(new URL('../../vendor/mermaid/dist/mermaid.min.js', import.meta.url), 'utf8'),
    readFile(new URL('..' + diagramScript, import.meta.url), 'utf8'),
  ]);
  const diagram = (mermaid + '\n;' + renderer).replaceAll('\r\n', '\n');
  const hash = createHash('sha256').update(diagram).digest('base64');
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; script-src 'sha256-" + hash + "'; style-src 'self' 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts");
  res.writeHead(200, { 'Content-Type': types.html });
  res.end('<!doctype html><meta charset="utf-8"><title>Mermaid</title><script>' + diagram + '</script>');
}

export function createAssets({ marked, cjk, highlight }: typeof import('../adapter/index.ts').markdownScripts) {
  const scripts = new Map([
    ['/frontend/marked.js', marked],
    ['/frontend/marked-cjk.js', cjk],
    ['/frontend/highlight.js', highlight],
    ['/frontend/powershell.js', new URL('../../vendor/powershell.js', import.meta.url)],
    ['/frontend/marked-footnote.js', new URL('../../vendor/marked-footnote/dist/index.umd.js', import.meta.url)],
    ['/frontend/katex.js', new URL('katex.min.js', katex)],
  ]);
  const vendors = new Map(scripts);
  vendors.set('/sense.svg', new URL('../../sense.svg', import.meta.url));
  vendors.set('/interface/styles/katex.css', new URL('katex.min.css', katex));

  function isPublic(path: string) {
    return path === '/interface/login' || publicFiles.has(path) || /^\/interface\/(?:styles|components|icons|fonts|atoms\/styles)\/[\w-]+\.(css|woff2)$/.test(path);
  }

  async function serve(path: string, res: ServerResponse, navigation = false) {
    if (path === '/' || path === '/interface') {
      res.writeHead(302, { Location: './interface/' });
      return res.end();
    }
    if (['/interface/', '/interface/index.html', '/interface/login'].includes(path)) {
      let html = await readFile(new URL('../interface/index.html', import.meta.url), 'utf8');
      if (path !== '/interface/login') {
        const tags = [...scripts.keys()].map(src => '  <script defer src="' + src + '"></script>');
        html = html.replace('</head>', [...tags, '</head>'].join('\n'));
        res.setHeader('Content-Security-Policy', contentPolicy(true));
      }
      res.writeHead(200, { 'Content-Type': types.html });
      return res.end(html);
    }
    if (path === diagramPage) return serveDiagram(res);
    const font = path.match(/^\/interface\/styles\/fonts\/(KaTeX_[\w-]+\.woff2)$/)?.[1];
    const vendor = font ? new URL('fonts/' + font, katex) : vendors.get(path);
    const file = vendor ? await readFile(vendor).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }) : await readAsset(path);
    if (file === null && navigation) {
      const html = await readFile(new URL('../interface/index.html', import.meta.url), 'utf8');
      res.writeHead(404, { 'Content-Type': types.html });
      return res.end(html.replace('id="app"', 'id="app" data-missing').replace('/frontend/main.js', '/interface/index.js'));
    }
    if (file === null) return json(res, 404, { code: 'NOT_FOUND' });
    res.writeHead(200, { 'Content-Type': types[path.slice(path.lastIndexOf('.') + 1)] });
    res.end(file);
  }

  return { isPublic, serve };
}
