import type { PackageSource, ResolvedResource, SettingsManager } from '@earendil-works/pi-coding-agent';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { agentRuntime } from './runtime.ts';

const { sdk, agentDir } = await agentRuntime();
// Use the same path matchers as this installation of Pi.
const piRequire = createRequire(import.meta.resolve('@earendil-works/pi-coding-agent'));
const ignore: typeof import('ignore') = piRequire('ignore');
const { minimatch }: typeof import('minimatch') = piRequire('minimatch');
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

export const settingsPath = join(agentDir, 'settings.json');

// Fingerprint directories as well as files: adding, removing or replacing a skill
// invalidates the snapshot without walking or parsing the whole tree on every send.
export class SourceIndex {
  private stamps = new Map<string, string>();
  private stamp(path: string) {
    const info = inspect(path);
    return info ? `${info.dev}:${info.ino}:${info.ctimeNs}:${info.size}` : '';
  }
  track(path: string) {
    if (!this.stamps.has(path)) this.stamps.set(path, this.stamp(path));
  }
  current() {
    try {
      for (const [path, value] of this.stamps) if (this.stamp(path) !== value) return false;
      return true;
    } catch { return false; }
  }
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
export function readSettingsText() {
  return inspect(settingsPath) ? readLocal(settingsPath) : undefined;
}

export function readSettings() {
  try {
    const raw = readSettingsText();
    const settings = sdk.SettingsManager.fromStorage({ withLock(_scope, read) { read(raw); } }, { projectTrusted: false });
    const config = settings.getGlobalSettings();
    if (settings.drainErrors().length || Array.isArray(config) ||
        (config.enableSkillCommands !== undefined && typeof config.enableSkillCommands !== 'boolean') ||
        resourceTypes.some(key => config[key] !== undefined && !strings(config[key]))) {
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
function guardTree(path: string, index: SourceIndex, seen = new Set<string>(), glob = false) {
  index.track(path);
  const info = inspect(path);
  if (!info || seen.has(path)) return;
  if (!info.isDirectory()) { fileInfo(path); return; }
  for (const item of readdirSync(path, { withFileTypes: true })) {
    if (!glob && item.name === 'node_modules') continue;
    if (item.name.startsWith('.') && !['.gitignore', '.ignore', '.fdignore'].includes(item.name)) continue;
    const child = join(path, item.name);
    if (item.isDirectory()) guardTree(child, index, seen, glob);
    else if (!item.isFile() || /(?:\.md|\.json|\.gitignore|\.ignore|\.fdignore)$/.test(item.name)) { fileInfo(child); index.track(child); }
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

function guardPackage(root: string, index: SourceIndex, seen: Set<string>) {
  index.track(root);
  index.track(join(root, 'package.json'));
  if (!inspect(root)?.isDirectory()) unavailable();
  const manifest = packageManifest(root);
  const globTrees = new Set<string>();
  for (const key of resourceTypes) {
    guardTree(join(root, key), index, seen);
    for (const entry of manifest?.[key] ?? []) {
      if (/^[!+-]/.test(entry)) continue;
      const path = resolve(root, entry);
      if (!inside(root, path)) unavailable();
      if (/[*?]/.test(entry)) {
        if (isAbsolute(entry) || entry.split(/[\\/]/).some(part => part === '..' || part === 'node_modules' || (part.startsWith('.') && part !== '.'))) unavailable();
        // Package globs can enter node_modules even though normal skill discovery skips it.
        guardTree(root, index, globTrees, true);
      } else guardTree(path, index, seen);
    }
  }
}

function resourceSettings(cwd: string, settings: SettingsManager, index: SourceIndex, skipped: () => void) {
  const seen = new Set<string>();
  for (const dir of [...resourceTypes.map(key => join(agentDir, key)), join(home, '.agents', 'skills')]) {
    try { guardTree(dir, index, seen); }
    catch { skipped(); return; } // Never hand unsafe implicit roots to Pi, even with noSkills.
  }
  const config = settings.getGlobalSettings();
  const lookup = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: settings });
  for (const key of resourceTypes) {
    config[key] = (config[key] ?? []).filter(entry => {
      if (/^[!+-]|[*?]/.test(entry)) return true;
      try {
        const path = localPath(entry);
        index.track(path);
        if (!inspect(path)) unavailable();
        guardTree(path, index, seen);
        return true;
      } catch { skipped(); return false; }
    });
  }
  config.packages = settings.getPackages().filter((pkg: PackageSource) => {
    try {
      const source = typeof pkg === 'string' ? pkg : pkg.source;
      const root = packageRoot(lookup, source);
      if (!root) unavailable();
      guardPackage(root, index, seen);
      return true;
    } catch { skipped(); return false; }
  });
  return sdk.SettingsManager.inMemory(config, { projectTrusted: false });
}

export type ExtensionPaths = { paths: { path: string; extensionPath: string }[]; failed: boolean };

// Pi's implicit roots cannot be switched off before resolution. When one is unsafe,
// use only verified local Markdown files. Never follow a link just to filter it later.
function localSkills(root: string, index: SourceIndex, skipped: () => void, agents = false) {
  const files: string[] = [];
  function walk(path: string, ignored: (file: string, directory?: boolean) => boolean) {
    try {
      index.track(path);
      const info = inspect(path);
      if (!info) return;
      if (info.isFile()) { if (path.endsWith('.md')) files.push(path); return; }
      const rules = ignore();
      for (const name of ['.gitignore', '.ignore', '.fdignore']) {
        const spec = join(path, name);
        if (inspect(spec)) { index.track(spec); rules.add(readLocal(spec)); }
      }
      const skip = (file: string, directory = false) => ignored(file, directory) ||
        rules.ignores(relative(path, file).split(sep).join('/') + (directory ? '/' : ''));
      const children = readdirSync(path, { withFileTypes: true });
      const declared = join(path, 'SKILL.md');
      if (children.some(item => item.name === 'SKILL.md') && !skip(declared)) {
        fileInfo(declared);
        index.track(declared);
        files.push(declared);
        return;
      }
      for (const item of children) {
        if (item.name.startsWith('.') || item.name === 'node_modules') continue;
        const child = join(path, item.name);
        if (skip(child, item.isDirectory())) continue;
        if (item.isSymbolicLink()) { skipped(); continue; }
        if (item.isDirectory() || (item.isFile() && item.name.endsWith('.md') && (agents ? path !== root : path === root))) walk(child, skip);
      }
    } catch { skipped(); }
  }
  walk(root, () => false);
  return files;
}

function enabled(path: string, base: string, patterns: string[]) {
  const exact = [path];
  if (basename(path) === 'SKILL.md') exact.push(dirname(path));
  const candidates = exact.flatMap(file => [file, relative(base, file), basename(file)]).map(file => file.split(sep).join('/'));
  let include = true, force = false;
  for (const pattern of patterns) {
    if (pattern.startsWith('!') && candidates.some(file => minimatch(file, pattern.slice(1)))) include = false;
    if (/^[+-]/.test(pattern) && exact.includes(localPath(pattern.slice(1), base))) {
      if (pattern.startsWith('-')) return false;
      force = true;
    }
  }
  return force || include;
}

export function extensionResources(cwd: string, sources: ExtensionPaths, patterns: string[], index: SourceIndex, skipped: () => void) {
  const result: ResolvedResource[] = [];
  if (sources.failed) skipped();
  for (const { path, extensionPath } of sources.paths) {
    try {
      const root = localPath(path, cwd);
      if (!inspect(root)) { index.track(root); skipped(); continue; }
      for (const file of localSkills(root, index, skipped)) {
        result.push({ path: file, enabled: enabled(file, agentDir, patterns),
          metadata: { source: `extension:${basename(extensionPath)}`, scope: 'temporary', origin: 'top-level', baseDir: dirname(extensionPath) } });
      }
    } catch { skipped(); }
  }
  return result;
}

export async function resolveSources(cwd: string, settings: SettingsManager, index: SourceIndex, skipped: () => void) {
  const manager = resourceSettings(cwd, settings, index, skipped);
  if (!manager) {
    const skills: ResolvedResource[] = [];
    const patterns = settings.getSkillPaths();
    const add = (root: string, baseDir: string, source: string, agents = false) => {
      for (const path of localSkills(root, index, skipped, agents)) {
        skills.push({ path, enabled: enabled(path, baseDir, patterns), metadata: { source, baseDir, scope: 'user', origin: 'top-level' } });
      }
    };
    for (const entry of patterns) if (!/^[!+-]|[*?]/.test(entry)) {
      try { add(localPath(entry), agentDir, 'local'); } catch { skipped(); }
    }
    add(join(agentDir, 'skills'), agentDir, 'auto');
    add(join(home, '.agents', 'skills'), join(home, '.agents'), 'auto', true);
    return { skills, otherResources: 'isolated' };
  }
  const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: manager });
  const resolved = await resolver.resolve(async () => { skipped(); return 'skip' as const; });
  const otherResources = JSON.stringify([resolved.extensions, resolved.prompts, resolved.themes]
    .map(group => group.filter(item => item.enabled).map(item => item.path)));
  return { skills: resolved.skills, otherResources };
}

// Resolve packages only once. Pass Pi the already resolved files, never package specifiers:
// DefaultResourceLoader.reload() has no onMissing callback and could otherwise install them.
export async function sessionResources(cwd: string) {
  const manager = resourceSettings(cwd, readSettings(), new SourceIndex(), () => {});
  if (!manager) return;
  const config = manager.getGlobalSettings();
  if (config.packages?.length) {
    const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: manager });
    const resolved = await resolver.resolve(async () => 'skip' as const);
    for (const key of ['extensions', 'prompts', 'themes'] as const) {
      config[key] = resolved[key].map(item => item.path);
      for (const item of resolved[key]) if (!item.enabled) config[key].push(`-${item.path}`);
    }
  }
  config.packages = [];
  config.skills = [];
  return sdk.SettingsManager.inMemory(config, { projectTrusted: false });
}
