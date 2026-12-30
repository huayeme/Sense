import type { PackageSource, SettingsManager } from '@earendil-works/pi-coding-agent';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentRuntime } from './runtime.ts';

const { sdk, agentDir } = await agentRuntime();
const home = join(agentDir, 'home');
const resourceTypes = ['skills', 'extensions', 'prompts', 'themes'] as const;

export class SkillError extends Error {
  readonly code: 'NOT_FOUND' | 'SKILL_UNAVAILABLE' | 'SKILL_CHANGED' | 'SKILL_SETTINGS' | 'SKILL_CONFLICT' | 'SKILL_INTERRUPTED';
  constructor(code: SkillError['code']) {
    super(code);
    this.code = code;
  }
}

function inside(root: string, path: string) {
  const name = relative(root, path);
  return !isAbsolute(name) && name !== '..' && !name.startsWith(`..${sep}`);
}

function unavailable(): never { throw new SkillError('SKILL_UNAVAILABLE'); }

// Inspect each ancestor before accessing its child. realpath() alone already follows links.
function inspect(path: string) {
  if (!inside(agentDir, path) || path === agentDir || path !== resolve(path)) unavailable();
  let current = agentDir;
  for (const part of relative(agentDir, path).split(sep)) {
    const parent = lstatSync(current, { throwIfNoEntry: false });
    if (!parent) return;
    if (!parent.isDirectory()) unavailable();
    current = join(current, part);
  }
  const info = lstatSync(current, { bigint: true, throwIfNoEntry: false });
  if (info && !info.isDirectory() && (!info.isFile() || info.nlink !== 1n)) unavailable();
  return info;
}

export function fileInfo(path: string) {
  const info = inspect(path);
  if (!info?.isFile() || path.trim() !== path) unavailable();
  return info;
}

export function readLocal(path: string) {
  const info = fileInfo(path);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (opened.dev !== info.dev || opened.ino !== info.ino || opened.nlink !== 1n) throw new SkillError('SKILL_CHANGED');
    return readFileSync(fd, 'utf8');
  } finally { closeSync(fd); }
}

export function localPath(input: string, base = agentDir) {
  const path = input.trim();
  if (path.startsWith('file:')) return resolve(fileURLToPath(path));
  if (path === '~' || path.startsWith('~/') || path.startsWith(`~${sep}`)) return resolve(home, path.slice(2));
  return resolve(base, path);
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

// SettingsManager.create takes a filesystem lock even for reads. Queries use an immutable copy.
export function readSettings() {
  try {
    const path = join(agentDir, 'settings.json');
    const raw = inspect(path) ? readLocal(path) : undefined;
    const settings = sdk.SettingsManager.fromStorage({ withLock(_scope, read) { read(raw); } }, { projectTrusted: false });
    const config = settings.getGlobalSettings();
    if (settings.drainErrors().length || resourceTypes.some(key => config[key] !== undefined && !strings(config[key]))) {
      throw new SkillError('SKILL_SETTINGS');
    }
    if (config.packages !== undefined && !Array.isArray(config.packages)) throw new SkillError('SKILL_SETTINGS');
    for (const pkg of config.packages ?? []) {
      if (typeof pkg === 'string') continue;
      if (!pkg || typeof pkg.source !== 'string' || resourceTypes.some(key => pkg[key] !== undefined && !strings(pkg[key]))) {
        throw new SkillError('SKILL_SETTINGS');
      }
    }
    return settings;
  } catch { throw new SkillError('SKILL_SETTINGS'); }
}

// Pi traverses links and reads ignore files *during* resolution, including with noSkills.
// Preflight the trees before either the catalog resolver or the session loader sees them.
export function guardTree(path: string, seen = new Set<string>(), glob = false) {
  const info = inspect(path);
  if (!info || seen.has(path)) return;
  if (!info.isDirectory()) { fileInfo(path); return; }
  for (const item of readdirSync(path, { withFileTypes: true })) {
    if (!glob && item.name === 'node_modules') continue;
    if (item.name.startsWith('.') && !['.gitignore', '.ignore', '.fdignore'].includes(item.name)) continue;
    const child = join(path, item.name);
    if (item.isDirectory()) guardTree(child, seen, glob);
    else if (!item.isFile() || /(?:\.md|\.json|\.gitignore|\.ignore|\.fdignore)$/.test(item.name)) fileInfo(child);
  }
  seen.add(path);
}

export function packageManifest(root: string) {
  const path = join(root, 'package.json');
  if (!inspect(path)) return;
  const manifest = JSON.parse(readLocal(path).replace(/^\uFEFF/, '')).pi;
  if (!manifest || !resourceTypes.some(key => strings(manifest[key]))) return;
  const declarations: Partial<Record<typeof resourceTypes[number], string[]>> = {};
  for (const key of resourceTypes) if (strings(manifest[key])) declarations[key] = manifest[key];
  return declarations;
}

function packageRoot(lookup: InstanceType<typeof sdk.DefaultPackageManager>, source: string) {
  if (source.startsWith('npm:')) {
    // getInstalledPath() falls back to running npm root -g on a missing managed package.
    const name = /^((?:@[\w.-]+\/)?[\w.-]+)(?:@.+)?$/.exec(source.slice(4).trim())?.[1];
    if (!name || name.split('/').some(part => part === '.' || part === '..')) unavailable();
    return join(agentDir, 'npm', 'node_modules', name);
  }
  if (/^(git:|github:|https?:|ssh:|git@)/.test(source)) return lookup.getInstalledPath(source, 'user');
  return localPath(source);
}

function guardPackage(root: string, seen: Set<string>) {
  if (!inspect(root)?.isDirectory()) unavailable();
  const manifest = packageManifest(root);
  const globTrees = new Set<string>();
  for (const key of resourceTypes) {
    guardTree(join(root, key), seen);
    for (const entry of manifest?.[key] ?? []) {
      if (/^[!+-]/.test(entry)) continue;
      const path = resolve(root, entry);
      if (!inside(root, path)) unavailable();
      if (/[*?]/.test(entry)) {
        if (isAbsolute(entry) || entry.split(/[\\/]/).some(part => part === '..' || part === 'node_modules' || (part.startsWith('.') && part !== '.'))) unavailable();
        // Package globs can enter node_modules even though normal skill discovery skips it.
        guardTree(root, globTrees, true);
      } else guardTree(path, seen);
    }
  }
}

export function resourceSettings(cwd: string, settings: SettingsManager, skipped: () => void) {
  const seen = new Set<string>();
  for (const dir of [...resourceTypes.map(key => join(agentDir, key)), join(home, '.agents', 'skills')]) guardTree(dir, seen);
  const config = settings.getGlobalSettings();
  const lookup = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: settings });
  for (const key of resourceTypes) {
    config[key] = (config[key] ?? []).filter(entry => {
      if (/^[!+-]|[*?]/.test(entry)) return true;
      try {
        const path = localPath(entry);
        if (!inspect(path)) unavailable();
        guardTree(path, seen);
        return true;
      } catch { skipped(); return false; }
    });
  }
  config.packages = settings.getPackages().filter((pkg: PackageSource) => {
    try {
      const source = typeof pkg === 'string' ? pkg : pkg.source;
      const root = packageRoot(lookup, source);
      if (!root) unavailable();
      guardPackage(root, seen);
      return true;
    } catch { skipped(); return false; }
  });
  return sdk.SettingsManager.inMemory(config, { projectTrusted: false });
}

// DefaultResourceLoader does not expose resolve(onMissing). Exclude mismatched installed
// versions up front so opening a session cannot turn discovery into a package update.
export async function sessionResources(cwd: string) {
  const settingsManager = resourceSettings(cwd, readSettings(), () => {});
  const packages = settingsManager.getPackages();
  if (!packages.length) return settingsManager;
  const missing = new Set<string>();
  const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager });
  await resolver.resolve(async source => { missing.add(source); return 'skip' as const; });
  if (!missing.size) return settingsManager;
  const config = settingsManager.getGlobalSettings();
  config.packages = packages.filter(pkg => !missing.has(typeof pkg === 'string' ? pkg : pkg.source));
  return sdk.SettingsManager.inMemory(config, { projectTrusted: false });
}
