import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { i18n } from './i18n.ts';

export async function acquireInstance(root: string) {
  const directory = join(root, 'temp');
  const path = join(directory, 'instance.lock');
  let lock: DatabaseSync | undefined;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    lock = new DatabaseSync(path, { timeout: 0 });
    lock.exec('BEGIN EXCLUSIVE');
    return lock.close.bind(lock);
  } catch (cause) {
    const error = cause as NodeJS.ErrnoException & {errcode: number; errstr?: string};
    lock?.close();
    if (error.errcode === 5) throw new Error(i18n.server.alreadyRunning(root));
    throw new Error(i18n.server.lockFailed(path, String(error.code)));
  }
}
