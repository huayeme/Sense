import type { ServerResponse } from 'node:http';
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
  '/interface/fonts/inter-latin-wght-normal.woff2',
  '/interface/fonts/jetbrains-mono-latin-wght-normal.woff2',
  '/interface/fonts/HarmonyOS_Sans_SC_Regular.woff2',
  '/interface/fonts/HarmonyOS_Sans_SC_Medium.woff2',
  '/interface/fonts/HarmonyOS_Sans_SC_Bold.woff2',
  '/frontend/main.js', '/frontend/access.js', '/frontend/session.js',
  '/interface/index.js', '/interface/access.js', '/interface/preferences.js',
  '/interface/access.css',
  '/interface/i18n/index.js', '/interface/i18n/zh-CN.js',
]);

const uiPath = /^\/(?:interface|frontend)\/(?:[\w-]+\/)*[\w-]+\.(?:js|css|woff2)$/;
const providerIcon = /^\/interface\/icons\/providers\/[a-z0-9-]+\.svg$/;
const katex = new URL('../../vendor/katex/dist/', import.meta.url);
const diagramPage = '/interface/markdown/diagram.html';
const diagramScript = '/interface/markdown/sandbox.js';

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

// Separate entry graphs: the public login must never serve the signed-in application.
type Entry = 'app' | 'access';
async function buildEntry(entry: Entry) {
  const { build } = await import('vite');
  const built = await build({
    configFile: false, logLevel: 'error', publicDir: false, envFile: false,
    root: fileURLToPath(new URL('../interface/', import.meta.url)),
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: `${entry}.tsx`, formats: ['es'] } },
  });
  const bundle = Array.isArray(built) ? built[0] : built;
  if (!('output' in bundle)) throw new Error('Unexpected UI watcher');
  const js = bundle.output.find(file => file.type === 'chunk' && file.isEntry);
  const css = bundle.output.find(file => file.fileName.endsWith('.css'));
  if (js?.type !== 'chunk' || css?.type !== 'asset') throw new Error('Incomplete UI bundle');
  return { js: js.code, css: css.source };
}
const building = new Map<Entry, ReturnType<typeof buildEntry>>();

// A snapshot belongs to one immutable source tree. Live servers keep only in-flight builds.
export function createUiSnapshot() {
  return { entries: new Map<Entry, ReturnType<typeof buildEntry>>(), scripts: new Map<string, string>() };
}
export type UiSnapshot = ReturnType<typeof createUiSnapshot>;

export async function readAsset(path: string, snapshot?: UiSnapshot) {
  const match = /^\/interface\/(access|app)\.(js|css)$/.exec(path);
  if (match) {
    const entry = match[1] as Entry;
    const entries = snapshot?.entries ?? building;
    let pending = entries.get(entry);
    if (!pending) {
      pending = buildEntry(entry);
      entries.set(entry, pending);
      const discard = () => entries.delete(entry);
      pending.then(snapshot ? undefined : discard, discard);
    }
    return (await pending)[match[2] === 'js' ? 'js' : 'css'];
  }
  if (path === diagramScript || (!uiPath.test(path) && !providerIcon.test(path))) return null;
  const cached = snapshot?.scripts.get(path);
  if (cached !== undefined) return cached;
  const file = await readUiAsset(path);
  if (file || !path.endsWith('.js')) return file;
  const source = path.slice(0, -3) + '.ts';
  const bytes = await readUiAsset(source);
  if (!bytes) return null;
  const { default: ts } = await import('typescript');
  const script = ts.transpileModule(bytes.toString(), {
    fileName: source,
    compilerOptions: { target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, rewriteRelativeImportExtensions: true },
  }).outputText;
  snapshot?.scripts.set(path, script);
  return script;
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

export function createAssets({ marked, cjk, highlight }: typeof import('../adapter/index.ts').markdownScripts, snapshot?: UiSnapshot) {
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
  vendors.set('/interface/markdown/katex.css', new URL('katex.min.css', katex));

  function isPublic(path: string) {
    return path === '/interface/login' || publicFiles.has(path);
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
        tags.unshift('  <link rel="stylesheet" href="/interface/markdown/katex.css">');
        html = html.replace('/interface/access.css', '/interface/app.css')
          .replace('id="app"', 'id="app" data-site')
          .replace('</head>', [...tags, '</head>'].join('\n'));
        res.setHeader('Content-Security-Policy', contentPolicy(true));
      }
      res.writeHead(200, { 'Content-Type': types.html });
      return res.end(html);
    }
    if (path === diagramPage) return serveDiagram(res);
    const font = path.match(/^\/interface\/markdown\/fonts\/(KaTeX_[\w-]+\.woff2)$/)?.[1];
    const vendor = font ? new URL('fonts/' + font, katex) : vendors.get(path);
    const file = vendor ? await readFile(vendor).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }) : await readAsset(path, snapshot);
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
