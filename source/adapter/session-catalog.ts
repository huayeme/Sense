import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionManager } from '@earendil-works/pi-coding-agent';

type Row = { id: string; title: string; updatedAt: number; path: string; revision: string };

async function revisions(dir: string) {
  const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const files = new Map<string, string>();
  await Promise.all(names.filter(name => name.endsWith('.jsonl')).map(async name => {
    const path = join(dir, name);
    const file = await stat(path, { bigint: true }).catch(() => null);
    if (file?.isFile()) files.set(path, `${file.dev}:${file.ino}:${file.ctimeNs}:${file.mtimeNs}:${file.size}`);
  }));
  return files;
}

// Keep only the most recent workspace's summaries. Pi owns discovery, titles
// and ordering. Never cache its allMessagesText or parse a second JSONL dialect.
export function sessionCatalog(manager: typeof SessionManager) {
  let saved: { cwd: string; rows: Row[] } | undefined;
  const pending = new Map<string, Promise<Row[]>>();
  async function load(cwd: string) {
    // Creation is lazy: this resolves Pi's configured directory without writing a session.
    const dir = manager.create(cwd).getSessionDir();
    const files = await revisions(dir);
    if (saved?.cwd === cwd && saved.rows.length === files.size &&
      saved.rows.every(row => files.get(row.path) === row.revision)) return saved.rows;
    const rows = (await manager.list(cwd)).filter(row => row.cwd === cwd).map(row => ({
      id: row.id, title: row.name || row.firstMessage, updatedAt: row.modified.getTime(),
      path: row.path, revision: files.get(row.path) ?? '',
    }));
    // Use the *pre-read* revisions. A write during list() must invalidate
    // both these summaries and the search index on the next read.
    saved = { cwd, rows };
    return rows;
  }
  return (cwd: string) => {
    if (!pending.has(cwd)) pending.set(cwd, load(cwd).finally(() => pending.delete(cwd)));
    return pending.get(cwd)!;
  };
}
