import { lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function databasePath(dataDir) {
  const directory = join(dataDir, 'database');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!lstatSync(directory).isDirectory()) throw new Error(`无效的数据库目录：${directory}`);

  const path = join(directory, 'sense.db');
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && (!file.isFile() || file.nlink !== 1)) throw new Error(`无效的数据库文件：${path}`);

  return path;
}

export function openDatabase(dataDir) {
  const db = new DatabaseSync(dataDir === undefined ? ':memory:' : databasePath(dataDir));
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS enabled_models (
      provider TEXT NOT NULL, type TEXT NOT NULL, model_id TEXT NOT NULL,
      PRIMARY KEY (provider, type, model_id)
    ) WITHOUT ROWID`);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
