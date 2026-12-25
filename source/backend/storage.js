import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const projectRoot = resolve(import.meta.dirname, '../..');
const defaults = {
  host: '127.0.0.1',
  port: 5700,
  dataDir: './data',
  defaultWorkspace: './data/workspace',
};

// Check each component before creating a directory so links cannot redirect writes.
function directory(root, value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('目录路径不能为空');
  const parts = relative(root, resolve(root, value)).split(sep);
  if (parts[0] === '..') throw new Error(`目录必须位于项目内：${value}`);
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (!info) mkdirSync(path, { mode: 0o700 });
    else if (!info.isDirectory()) throw new Error(`无效的目录：${path}`);
  }
  return path;
}

function fileExists(path) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return false;
  if (!info.isFile() || info.nlink !== 1) throw new Error(`无效的文件：${path}`);
  return true;
}

export function loadConfig(root = projectRoot) {
  const path = join(root, 'config.json');
  if (!fileExists(path)) {
    writeFileSync(path, JSON.stringify(defaults, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  const { host, port, dataDir, defaultWorkspace } = JSON.parse(readFileSync(path, 'utf8'));
  if (!isIP(host)) throw new Error('config.json：host 必须是 IP 地址');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('config.json：port 必须是 1 至 65535 的整数');
  }
  return {
    host, port,
    dataDir: directory(root, dataDir),
    defaultWorkspace: directory(root, defaultWorkspace),
  };
}

export function openDatabase(dataDir) {
  const path = join(directory(dataDir, 'database'), 'sense.db');
  const fresh = !fileExists(path);
  const db = new DatabaseSync(path);
  try {
    // Write a valid SQLite header without creating any tables.
    if (fresh) db.exec('PRAGMA user_version = 0');
    else db.exec('PRAGMA schema_version');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
