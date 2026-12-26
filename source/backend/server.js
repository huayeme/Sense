import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openProviders, ProviderError } from '../adapter/index.js';
import { loadConfig } from './config.js';
import { providerService } from './providers.js';

const source = resolve(import.meta.dirname, '..');
const files = new Map([
  ['/', 'interface/index.html'],
  ['/app.js', 'frontend/app.js'],
  ['/ui.js', 'interface/components/providers.js'],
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

export function createSite(adapter, dataDir) {
  const service = providerService(adapter, dataDir);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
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
        const read = action === 'catalog';
        if (req.method !== (read ? 'GET' : 'POST')) return send(res, 405, { error: 'invalid' });
        if (!read && (req.headers['content-type'] !== 'application/json' || req.headers['x-sense'] !== '1')) {
          return send(res, 403, { error: 'forbidden' });
        }
        return send(res, 200, await service.request(action, read ? {} : await body(req)));
      }
      const file = /^\/icons\/[a-z0-9-]+\.svg$/.test(path) ? `interface${path}` : files.get(path);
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
  const { host, port, dataDir } = loadConfig();
  if (!['127.0.0.1', '::1', '0.0.0.0'].includes(host)) throw new Error('Unsupported listen address.');
  const site = createSite(await openProviders(), dataDir);
  site.server.listen(port, host, () => console.log(`Sense http://${host === '::1' ? '[::1]' : host}:${port}/`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => site.close());
}
