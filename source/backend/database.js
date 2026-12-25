import { lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dataDir) {
  const directory = join(dataDir, 'database');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!lstatSync(directory).isDirectory()) throw new Error(`无效的数据库目录：${directory}`);

  const path = join(directory, 'sense.db');
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && (!file.isFile() || file.nlink !== 1)) throw new Error(`无效的数据库文件：${path}`);

  const db = new DatabaseSync(path);
  if (file) return db;
  try {
    // Write a valid SQLite header without creating tables.
    db.exec('PRAGMA user_version = 0');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
