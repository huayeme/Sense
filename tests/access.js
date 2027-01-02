import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createAccess } from '../source/backend/access.ts';
import { createUiSnapshot } from '../source/backend/assets.ts';
import { openDatabase } from '../source/backend/database.ts';
import { scratchData, trackServer } from './project.js';

const snapshot = createUiSnapshot();

export function browser(base, initialCookie = '') {
  const client = globalThis.fetch;
  let cookie = initialCookie;
  let csrfToken;
  async function request(path, data, headers = {}) {
    const response = await client(base + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {
        ...(cookie && { cookie }),
        ...(data !== undefined && { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken || '' }),
        ...headers,
      },
      body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    });
    const issued = response.headers.get('set-cookie');
    if (issued) cookie = issued.split(';')[0];
    return response;
  }
  async function state() {
    const response = await request('/api/me');
    assert.equal(response.status, 200);
    const info = await response.json();
    csrfToken = info.csrfToken;
    return info;
  }
  return { request, state, get cookie() { return cookie; } };
}

export async function launch(t, config) {
  const { createSite } = await import('../source/backend/server.ts');
  const site = await createSite(config, snapshot);
  let code;
  site.once('setupCode', value => { code = value; });
  await new Promise((resolve, reject) => site.once('error', reject).listen(0, '127.0.0.1', resolve));
  const close = trackServer(t, site);
  const base = `http://127.0.0.1:${site.address().port}`;
  return { base, code, close };
}

// Business routes start with an existing session. Only seed a new, disposable
// database we own; setup, password checks and cookie rotation use launch() directly.
export async function signedIn(t, defaultWorkspace) {
  const dataDir = await scratchData(t);
  const db = await openDatabase(dataDir);
  const sid = randomBytes(32).toString('base64url');
  try {
    createAccess(db);
    db.exec('INSERT INTO auth_owner (id, salt, password_hash) VALUES (1, randomblob(16), randomblob(64))');
    db.prepare('INSERT INTO auth_sessions (id, expires) VALUES (?, ?)')
      .run(createHash('sha256').update(sid).digest('hex'), Date.now() + 600_000);
  } finally { db.close(); }
  const { base, code } = await launch(t, { defaultWorkspace, dataDir });
  assert.equal(code, undefined);
  const guest = browser(base);
  assert.equal((await guest.state()).authenticated, false);
  const client = browser(base, guest.cookie.split('=')[0] + '=' + sid);
  assert.ok((await client.state()).authenticated);
  return { request: client.request, dataDir };
}
