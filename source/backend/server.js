import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { openProviders, ProviderError } from '../adapter/index.js';
import { loadConfig } from './config.js';
import { providerService } from './providers.js';

const source = resolve(import.meta.dirname, '..');
// All browser dependencies are local. Only these individual files are public.
const piAssets = '../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor';
const files = new Map([
  ['/diagram.html', 'interface/diagram.html'],
  ['/diagram.js', 'interface/components/diagram.js'],
  ['/marked.js', `${piAssets}/marked.min.js`],
  ['/marked-cjk.js', `${piAssets}/marked-cjk-friendly.min.js`],
  ['/highlight.js', `${piAssets}/highlight.min.js`],
  ['/powershell.js', '../vendor/powershell.js'],
  ['/marked-footnote.js', '../vendor/marked-footnote/dist/index.umd.js'],
  ['/mermaid.min.js', '../vendor/mermaid/dist/mermaid.min.js'],
  ['/katex/katex.min.js', '../vendor/katex/dist/katex.min.js'],
  ['/katex/katex.min.css', '../vendor/katex/dist/katex.min.css'],
  ['/settings.css', 'interface/styles/settings.css'],
  ['/markdown.css', 'interface/styles/markdown.css'],
  ['/activity.css', 'interface/styles/activity.css'],
  ['/home.js', 'interface/components/home.js'],
  ['/markdown.js', 'interface/components/markdown.js'],
  ['/common.js', 'interface/components/common.js'],
  ['/activities.js', 'interface/components/activities.js'],
  ['/providers.js', 'interface/components/providers.js'],
  ['/', 'interface/index.html'],
  ['/app.js', 'frontend/app.js'],
  ['/ui.js', 'interface/components/ui.js'],
  ['/dropdown.js', 'interface/components/dropdown.js'],
  ['/i18n.js', 'interface/i18n/index.js'],
  ['/style.css', 'interface/styles/main.css'],
  ['/fonts.css', 'interface/styles/fonts.css'],
  ['/fonts/inter-latin-wght-normal.woff2', 'interface/fonts/inter-latin-wght-normal.woff2'],
  ['/fonts/jetbrains-mono-latin-wght-normal.woff2', 'interface/fonts/jetbrains-mono-latin-wght-normal.woff2'],
]);
const mime = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', svg: 'image/svg+xml; charset=utf-8', woff2: 'font/woff2',
};

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_768) throw new ProviderError('invalid');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new ProviderError('invalid'); }
}

export function createSite(adapter, dataDir, workspace = '') {
  const service = providerService(adapter, dataDir);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; ";
    res.setHeader('Content-Security-Policy', policy + (req.url === '/diagram.html'
      ? "frame-ancestors 'self'; img-src data:; sandbox allow-scripts"
      : "frame-ancestors 'none'; frame-src 'self'; connect-src 'self'; img-src 'self' data: https:"));
    const { host, origin } = req.headers;
    // A wildcard listener accepts the IP the client actually connected to, not arbitrary hosts.
    const { localAddress, localPort } = req.socket;
    const address = localAddress === '::1' ? '[::1]' : localAddress;
    const loopback = address === '127.0.0.1' || address === '[::1]';
    const validHost = host === `${address}:${localPort}` || (loopback && host === `localhost:${localPort}`);
    if (!validHost || (origin && origin !== `http://${host}`)) return send(res, 403, { error: 'forbidden' });
    try {
      const path = req.url ?? '';
      if (path.startsWith('/api/')) {
        const action = path.slice(5);
        const read = action === 'catalog' || action === 'workspace';
        if (req.method !== (read ? 'GET' : 'POST')) return send(res, 405, { error: 'invalid' });
        if (!read && (req.headers['content-type'] !== 'application/json' || req.headers['x-sense'] !== '1')) {
          return send(res, 403, { error: 'forbidden' });
        }
        if (action === 'workspace') return send(res, 200, { path: workspace });
        return send(res, 200, await service.request(action, read ? {} : await body(req)));
      }
      const file = /^\/katex\/fonts\/KaTeX_[a-zA-Z0-9_-]+\.woff2$/.test(path) ? `../vendor/katex/dist/${path.slice(7)}`
        : /^\/icons\/[a-z0-9-]+\.svg$/.test(path) ? `interface${path}` : files.get(path);
      if (!file || req.method !== 'GET') return send(res, 404, { error: 'unknown' });
      const content = await readFile(join(source, file));
      res.writeHead(200, { 'Content-Type': mime[file.split('.').at(-1)] });
      res.end(content);
    } catch (error) {
      if (error instanceof ProviderError) return send(res, 400, { error: error.message });
      if (error.code === 'ENOENT') return send(res, 404, { error: 'unknown' });
      // SDK failures may contain secrets. Never forward exceptions or log request bodies.
      send(res, 500, { error: 'failed' });
    }
  });
  return { server, async close() {
    const stopped = new Promise(resolve => server.close(resolve));
    await service.close();
    await stopped;
  } };
}

if (import.meta.main) {
  if (process.env.PI_CODING_AGENT_DIR !== resolve(source, '../agent') || process.execPath !== resolve(source, '../runtime/bin/node')) {
    throw new Error('Use ./sense start');
  }
  const { host, port, dataDir, defaultWorkspace } = loadConfig();
  if (!['127.0.0.1', '::1', '0.0.0.0'].includes(host)) throw new Error('Unsupported listen address.');
  const path = relative(resolve(source, '..'), defaultWorkspace);
  const site = createSite(await openProviders(), dataDir, path.startsWith('..') ? defaultWorkspace : `./${path}`);
  site.server.listen(port, host, () => console.log(`Sense http://${host === '::1' ? '[::1]' : host}:${port}/`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => site.close());
}
