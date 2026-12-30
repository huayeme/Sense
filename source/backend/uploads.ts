import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Attachment } from '../adapter/index.ts';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { json } from './http.ts';

type Upload = Attachment & { chat: string; draft: number };

function validName(name: string | null): name is string {
  return !!name?.trim() && !/[\x00-\x1f\x7f/\\]/.test(name) && name !== '.' && name !== '..' && Buffer.byteLength(name) <= 255;
}

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (/^GIF8[79]a/.test(bytes.toString('latin1', 0, 6))) return 'image/gif';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

async function reserve(dir: string, original: string) {
  const ext = extname(original);
  const stem = original.slice(0, original.length - ext.length);
  for (let n = 0; ; n++) {
    let name = original;
    if (n) {
      const suffix = ` (${n})${ext}`;
      const chars = Array.from(stem);
      while (chars.length && Buffer.byteLength(chars.join('') + suffix) > 255) chars.pop();
      name = chars.join('') + suffix;
    }
    const path = join(dir, name);
    try { return { name, path, file: await open(path, 'wx', 0o600) }; }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause;
    }
  }
}

export async function createUploads(database: DatabaseSync, dataDir: string, workspace: string, hasChat: (id: string) => Promise<boolean>) {
  const base = await realpath(dataDir);
  const key = createHash('sha256').update(workspace).digest('hex');
  database.exec(`CREATE TABLE IF NOT EXISTS uploads (
    token TEXT PRIMARY KEY, workspace TEXT NOT NULL, chat TEXT NOT NULL,
    name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL,
    draft INTEGER NOT NULL CHECK(draft IN (0,1)), UNIQUE(workspace,chat,name)
  ) STRICT`);
  database.exec(`CREATE TABLE IF NOT EXISTS inherited_uploads (
    workspace TEXT, chat TEXT, token TEXT REFERENCES uploads(token) ON DELETE CASCADE,
    PRIMARY KEY (workspace,chat,token)
  ) STRICT`);
  const inherited = database.prepare('SELECT 1 FROM inherited_uploads WHERE workspace=? AND chat=? AND token=?');
  const grant = database.prepare('INSERT OR IGNORE INTO inherited_uploads VALUES(?,?,?)');
  const find = database.prepare('SELECT * FROM uploads WHERE workspace=? AND token=?');
  const owner = database.prepare('SELECT draft FROM uploads WHERE workspace=? AND chat=? LIMIT 1');
  const add = database.prepare('INSERT INTO uploads(token,workspace,chat,name,size,type,draft) VALUES(?,?,?,?,?,?,?)');
  const claim = database.prepare('UPDATE uploads SET draft=0 WHERE workspace=? AND chat=? AND draft=1');

  async function folder(chat: string, create = false) {
    if (!validName(chat)) throw new Error('INVALID_INPUT');
    let dir = base;
    for (const part of ['uploads', key, chat]) {
      dir = join(dir, part);
      if (create) await mkdir(dir, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error;
      });
      if (!(await lstat(dir)).isDirectory()) throw new Error('INVALID_INPUT');
    }
    return dir;
  }

  async function upload(req: IncomingMessage, res: ServerResponse, params: URLSearchParams) {
    const original = params.get('name');
    const id = params.get('id');
    if (req.headers['content-type'] !== 'application/octet-stream' || !validName(original) ||
        (id !== null && !validName(id)) || params.size !== (id === null ? 1 : 2)) {
      return json(res, 400, { code: 'INVALID_INPUT' });
    }
    if (id && !owner.get(key, id) && !await hasChat(id)) return json(res, 404, { code: 'NOT_FOUND' });
    const chat = id ?? randomUUID();
    const dir = await folder(chat, true);
    const { name, path, file } = await reserve(dir, original);
    const token = randomUUID();
    const header = Buffer.alloc(12);
    let size = 0, type;
    try {
      await pipeline(req, async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          if (size < header.length) chunk.copy(header, size);
          size += chunk.length;
          yield chunk;
        }
      }, file.createWriteStream());
      type = imageType(header);
      add.run(token, key, chat, name, size, type, id ? owner.get(key, id)?.draft ?? 0 : 1);
    } catch (error) {
      await file.close();
      await unlink(path);
      throw error;
    }
    json(res, 201, { token, chat, name, size, type });
  }

  async function resolve(tokens: unknown, id: string | null) {
    if (!Array.isArray(tokens) || new Set(tokens).size !== tokens.length) return null;
    const files: (Attachment & {path: string})[] = [];
    let chat = id;
    for (const token of tokens) {
      const row = typeof token === 'string' && find.get(key, token) as Upload | undefined;
      if (!row || !validName(row.name) || (chat && row.chat !== chat && (!id || !inherited.get(key, id, token))) || !!row.draft !== (id === null)) return null;
      chat ??= row.chat;
      const dir = await folder(row.chat);
      const path = join(dir, row.name);
      const stat = await lstat(path);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size !== row.size) return null;
      files.push({ token, path, name: row.name, type: row.type, size: row.size });
    }
    return { chat, files };
  }

  async function preview(res: ServerResponse, token: string | null) {
    const row = find.get(key, token) as Upload | undefined;
    if (!row?.type || !validName(row.name)) return json(res, 404, { code: 'NOT_FOUND' });
    const path = join(await folder(row.chat), row.name);
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size !== row.size) return json(res, 404, { code: 'NOT_FOUND' });
      res.writeHead(200, { 'Content-Type': row.type, 'Content-Length': row.size });
      await pipeline(file.createReadStream(), res);
    } finally { await file.close(); }
  }

  const release = database.prepare('UPDATE uploads SET draft=1 WHERE workspace=? AND chat=?');
  function inherit(source: string, target: string, tokens: string[]) {
    for (const token of tokens) {
      const row = find.get(key, token);
      if (row && !row.draft && (row.chat === source || inherited.get(key, source, token))) grant.run(key, target, token);
    }
  }
  return { upload, resolve, preview, inherit, claim: (chat: string) => claim.run(key, chat).changes > 0, release: (chat: string) => release.run(key, chat) };
}
