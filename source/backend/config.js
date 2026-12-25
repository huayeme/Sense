import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, relative, resolve, sep } from 'node:path';

const projectRoot = resolve(import.meta.dirname, '../..');
const defaults = {
  host: '127.0.0.1',
  port: 5700,
  dataDir: './data',
  defaultWorkspace: './data/workspace',
};

// Only create directories inside Sense, without writing through symlinks.
function createLocalDirectory(root, path) {
  const parts = relative(root, path).split(sep);
  if (parts[0] === '..') throw new Error(`不能在项目外创建目录：${path}`);
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    const info = lstatSync(current, { throwIfNoEntry: false });
    if (!info) mkdirSync(current, { mode: 0o700 });
    else if (!info.isDirectory()) throw new Error(`无效的目录：${current}`);
  }
}

export function loadConfig(root = projectRoot) {
  const path = join(root, 'config.json');
  if (!existsSync(path)) {
    writeFileSync(path, JSON.stringify(defaults, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  const config = JSON.parse(readFileSync(path, 'utf8'));
  const { host, port } = config;
  if (!isIP(host)) throw new Error('config.json：host 必须是 IP 地址');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('config.json：port 必须是 1 至 65535 的整数');
  }
  for (const key of ['dataDir', 'defaultWorkspace']) {
    if (typeof config[key] !== 'string' || !config[key].trim()) {
      throw new Error(`config.json：${key} 必须是非空路径`);
    }
  }
  const dataDir = resolve(root, config.dataDir);
  const defaultWorkspace = resolve(root, config.defaultWorkspace);
  createLocalDirectory(root, dataDir);
  const workspace = statSync(defaultWorkspace, { throwIfNoEntry: false });
  if (!workspace) createLocalDirectory(root, defaultWorkspace);
  else if (!workspace.isDirectory()) throw new Error(`工作目录无效：${defaultWorkspace}`);
  return { host, port, dataDir, defaultWorkspace };
}
