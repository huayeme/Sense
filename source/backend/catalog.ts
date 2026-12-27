import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Catalog } from '../adapter/index.ts';
import { createHash } from 'node:crypto';

export function catalogCache(load: () => Promise<Catalog>) {
  let current: {expires: number; pending: Promise<{body: Buffer; etag: string}>} | undefined;
  function invalidate() { current = undefined; }
  function read() {
    if (current && performance.now() < current.expires) return current.pending;
    const pending = Promise.resolve().then(load).then(data => {
      const body = Buffer.from(JSON.stringify(data));
      const etag = '"' + createHash('sha256').update(body).digest('hex') + '"';
      entry.expires = performance.now() + 30000;
      return { body, etag };
    }).catch((error: unknown) => {
      if (entry === current) invalidate();
      throw error;
    });
    const entry = { expires: Infinity, pending };
    current = entry;
    return pending;
  }
  async function send(req: IncomingMessage, res: ServerResponse) {
    const { body, etag } = await read();
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'private, no-cache');
      res.setHeader('Vary', 'Cookie');
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        return res.end();
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(body);
  }
  return { invalidate, send };
}
