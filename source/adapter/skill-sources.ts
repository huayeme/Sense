import type { PackageSource, ResolvedPaths, ResolvedResource, SettingsManager } from '@earendil-works/pi-coding-agent';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs';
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
  private watchers = new Map<string, FSWatcher>();
  private expires = 0;
  private expiry?: NodeJS.Timeout;
  private stamp(path: string) {
    const info = inspect(path);
    return info ? `${info.dev}:${info.ino}:${info.ctimeNs}:${info.size}` : '';
  }
  track(path: string) {
    if (!this.stamps.has(path)) this.stamps.set(path, this.stamp(path));
  }
  // Only published snapshots own watches. A directory watch covers replacements as
  // well as in-place edits. The lease bounds staleness on filesystems losing events.
  observe() {
    const lease = 30_000;
    this.expires = Date.now() + lease;
    this.expiry = setTimeout(() => this.dispose(), lease).unref();
    try {
      for (const path of this.stamps.keys()) {
        let dir = path;
        while (dir !== agentDir && !inspect(dir)?.isDirectory()) dir = dirname(dir);
        if (this.watchers.has(dir)) continue;
        const watcher = watch(dir, { persistent: false }, (_, name) => {
          if (!name || dir !== agentDir || this.stamps.has(join(dir, name)) ||
              [...this.stamps.keys()].some(file => inside(join(dir, name), file))) this.dispose();
        });
        watcher.on('error', () => this.dispose());
        this.watchers.set(dir, watcher);
      }
    } catch {
      this.dispose();
      // Watch limits or unsupported filesystems: use a short, bounded lease.
      this.expires = Date.now() + 1000;
    }
  }
  dispose() {
    clearTimeout(this.expiry);
    this.expires = 0;
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
  }
  fresh() {
    if (Date.now() >= this.expires) return false;
    try {
      return !this.stamps.has(settingsPath) || this.stamp(settingsPath) === this.stamps.get(settingsPath);
    } catch { return false; }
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

// A package is a single trust unit. Its manifest and declared resource trees
// must pass inspection before Pi may resolve its globs or read ignore files.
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

export type ExtensionPaths = { paths: { path: string; extensionPath: string }[]; failed: boolean };

// One traversal policy for configured, implicit and extension skill roots.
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
      if (children.some(item => item.name === 'SKILL.md' && item.isFile()) && !skip(declared)) {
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
    if (!/^[!+-]/.test(pattern)) continue;
    const target = pattern.slice(1);
    try {
      if (pattern.startsWith('!')) {
        const glob = (/^(?:~[\\/]|file:)/.test(target) ? localPath(target, base) : target).split(sep).join('/');
        if (candidates.some(file => minimatch(file, glob))) include = false;
      } else if (exact.includes(localPath(target, base))) {
        if (pattern.startsWith('-')) return false;
        force = true;
      }
    } catch { return false; }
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

type ResourceKind = 'extensions' | 'prompts' | 'themes';

// Enumerate implicit resources individually. A bad sibling must not force a new
// session to lose unrelated commands, templates, themes or package skills.
function implicitFiles(kind: ResourceKind, index: SourceIndex, skipped: () => void) {
  const root = join(agentDir, kind);
  const paths: string[] = [];
  function add(path: string) {
    try { fileInfo(path); index.track(path); paths.push(path); }
    catch { skipped(); }
  }
  function extension(dir: string) {
    const manifest = join(dir, 'package.json');
    index.track(dir);
    index.track(manifest);
    const declarations = packageManifest(dir)?.extensions;
    if (declarations?.length) {
      for (const entry of declarations) {
        const path = resolve(dir, entry);
        if (inside(dir, path)) add(path);
        else skipped();
      }
      return true;
    }
    for (const name of ['index.ts', 'index.js']) {
      const path = join(dir, name);
      if (inspect(path)) { add(path); return true; }
    }
    return false;
  }
  try {
    index.track(root);
    if (!inspect(root)?.isDirectory()) return paths;
    if (kind === 'extensions') {
      try { if (extension(root)) return paths; } catch { skipped(); }
    }
    const rules = ignore();
    for (const name of ['.gitignore', '.ignore', '.fdignore']) {
      const file = join(root, name);
      if (inspect(file)) { index.track(file); rules.add(readLocal(file)); }
    }
    for (const item of readdirSync(root, { withFileTypes: true })) {
      if (item.name.startsWith('.') || item.name === 'node_modules' || rules.ignores(item.name + (item.isDirectory() ? '/' : ''))) continue;
      const file = join(root, item.name);
      if (item.isSymbolicLink()) { skipped(); continue; }
      if (kind === 'extensions' && item.isDirectory()) {
        try { extension(file); } catch { skipped(); }
      } else if (item.isFile() && (kind === 'extensions' ? /\.[jt]s$/.test(item.name) : item.name.endsWith(kind === 'prompts' ? '.md' : '.json'))) add(file);
    }
  } catch { skipped(); }
  return paths;
}

// Pi 1.11 does not expose an option that stops *resolution* of implicit roots.
// Keep this SDK-specific seam instance-local. Never fall back to an unchecked scan.
function explicitResolver(cwd: string, settingsManager: SettingsManager) {
  const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager });
  if (typeof Reflect.get(resolver, 'addAutoDiscoveredResources') !== 'function') unavailable();
  Object.defineProperty(resolver, 'addAutoDiscoveredResources', { value: () => {} });
  return resolver;
}

export async function resolveSources(cwd: string, settings: SettingsManager, index: SourceIndex, skipped: () => void) {
  const config = settings.getGlobalSettings();
  const seen = new Set<string>();
  const lookup = explicitResolver(cwd, settings);
  config.packages = settings.getPackages().filter((pkg: PackageSource) => {
    try {
      const root = packageRoot(lookup, typeof pkg === 'string' ? pkg : pkg.source);
      if (!root) unavailable();
      guardPackage(root, index, seen);
      return true;
    } catch { skipped(); return false; }
  });
  const kinds = ['extensions', 'prompts', 'themes'] as const;
  for (const key of kinds) {
    config[key] = (config[key] ?? []).filter(entry => {
      if (/^[!+-]|[*?]/.test(entry)) return true;
      try {
        const path = localPath(entry);
        guardTree(path, index, seen);
        return !!inspect(path);
      } catch { skipped(); return false; }
    });
  }
  // Local skills are resolved below; Pi retains package manifest, version and
  // filter semantics, without ever installing a missing or mismatched package.
  config.skills = [];
  const resolver = explicitResolver(cwd, sdk.SettingsManager.inMemory(config, { projectTrusted: false }));
  const resolved = await resolver.resolve(async () => { skipped(); return 'skip' as const; });
  for (const kind of kinds) {
    const files = new Map<string, ResolvedResource>();
    const patterns = config[kind] ?? [];
    for (const item of resolved[kind]) {
      try { fileInfo(item.path); index.track(item.path); files.set(item.path, item); }
      catch { skipped(); }
    }
    for (const path of implicitFiles(kind, index, skipped)) {
      if (!files.has(path)) files.set(path, { path, enabled: enabled(path, agentDir, patterns),
        metadata: { scope: 'user', source: 'auto', origin: 'top-level', baseDir: agentDir } });
    }
    resolved[kind] = [...files.values()].sort((a, b) => Number(a.metadata.origin === 'package') - Number(b.metadata.origin === 'package'));
  }
  const patterns = settings.getSkillPaths();
  const skills: ResolvedResource[] = [];
  function add(root: string, baseDir: string, source: string, agents = false) {
    for (const path of localSkills(root, index, skipped, agents)) {
      skills.push({ path, enabled: enabled(path, baseDir, patterns), metadata: { source, baseDir, scope: 'user', origin: 'top-level' } });
    }
  }
  for (const entry of patterns) if (!/^[!+-]|[*?]/.test(entry)) {
    try {
      const path = localPath(entry);
      index.track(path);
      if (!inspect(path)) skipped();
      else add(path, agentDir, 'local');
    } catch { skipped(); }
  }
  add(join(agentDir, 'skills'), agentDir, 'auto');
  add(join(home, '.agents', 'skills'), join(home, '.agents'), 'auto', true);
  // Pi registers package paths before local aliases; an alias must not revive a
  // disabled package file. Distinct files still compete in local-first order.
  const packaged = new Set(resolved.skills.map(item => item.path));
  resolved.skills = [...skills.filter(item => !packaged.has(item.path)), ...resolved.skills];
  const otherResources = JSON.stringify(kinds.map(key => resolved[key].filter(item => item.enabled).map(item => item.path)));
  return { paths: resolved, otherResources };
}

// Reuse the verified paths, not settings that let the loader rediscover them.
export function useResolvedResources(loader: InstanceType<typeof sdk.DefaultResourceLoader>, paths?: ResolvedPaths) {
  const resolver = Reflect.get(loader, 'packageManager');
  if (!(resolver instanceof sdk.DefaultPackageManager)) unavailable();
  resolver.resolve = async () => {
    // Recheck executable resources at the point of use, including on cache hits.
    const ready = (items: ResolvedResource[] = []) => items.filter(item => {
      try { fileInfo(item.path); return item.enabled; } catch { return false; }
    });
    return structuredClone({ skills: [], extensions: ready(paths?.extensions),
      prompts: ready(paths?.prompts), themes: ready(paths?.themes) });
  };
}
