import type { PackageSource, ResolvedResource, SettingsManager } from '@earendil-works/pi-coding-agent';
import { randomUUID } from 'node:crypto';
import { renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { discoverSkills, invalidateSkills, publicSnapshot } from './skill-catalog.ts';
import { localPath, packageManifest, readSettings, readSettingsText, settingsPath, SkillError, SourceIndex } from './skill-sources.ts';

const { sdk, agentDir } = await agentRuntime();
let writes = Promise.resolve();

// Share Pi's lock (including realpath:false for the first write). A process-local
// queue alone does not serialize another Pi client updating the same settings field.
const { lockSync } = createRequire(import.meta.resolve('@earendil-works/pi-coding-agent'))('proper-lockfile') as {
  lockSync(path: string, options: { realpath: false }): () => void;
};

export async function readSkills(cwd: string, refresh = false) {
  await writes;
  return publicSnapshot(cwd, refresh);
}

function replaceSettings(next: ReturnType<SettingsManager['getGlobalSettings']>, field: 'packages' | 'skills') {
  // SDK reads migrate legacy settings in memory. Persist only our field, not an
  // incidental migration of transport, retry or other unrelated preferences.
  const text = readSettingsText()?.replace(/^\uFEFF/, '');
  const raw: Record<string, unknown> = text ? JSON.parse(text) : {};
  if (field === 'skills' && raw.skills && !Array.isArray(raw.skills) && next.enableSkillCommands !== undefined) {
    raw.enableSkillCommands = next.enableSkillCommands;
  }
  raw[field] = next[field];
  const temp = `${settingsPath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(raw, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temp, settingsPath);
  } catch {
    try { unlinkSync(temp); } catch { /* No staged file. */ }
    throw new SkillError('SKILL_SETTINGS');
  }
}

// Pi applies !globs, then +exact, then -exact. Preserve unrelated rules and explicit sources.
function override(resource: ResolvedResource, patterns: string[], enabled: boolean) {
  const base = resource.metadata.baseDir ?? agentDir;
  const path = resource.path;
  const targets = [path];
  if (basename(path) === 'SKILL.md') targets.push(dirname(path));
  const next = patterns.filter(pattern => !/^[+-]/.test(pattern) || !targets.includes(localPath(pattern.slice(1), base)));
  const key = resource.metadata.origin === 'package' ? relative(base, path) : path;
  next.push(`${enabled ? '+' : '-'}${key.split(sep).join('/')}`);
  return next;
}

function configurePackage(resource: ResolvedResource, packages: PackageSource[], enabled: boolean) {
  const index = packages.findIndex(pkg => (typeof pkg === 'string' ? pkg : pkg.source) === resource.metadata.source);
  if (index < 0 || !resource.metadata.packageRoot) throw new SkillError('SKILL_CHANGED');
  const pkg = packages[index];
  const config: Exclude<PackageSource, string> = typeof pkg === 'string' ? { source: pkg } : { ...pkg };
  if (typeof pkg === 'string') {
    // In Pi 1.11 converting a string source to a filter object can enable undeclared
    // conventional directories. Keep every resource omitted by an explicit manifest off.
    const manifest = packageManifest(resource.metadata.packageRoot);
    if (manifest) {
      for (const key of ['extensions', 'prompts', 'themes'] as const) if (!manifest[key]) config[key] = [];
    }
  }
  const patterns = config.skills?.length === 0 ? ['!**'] : config.skills ?? [];
  config.skills = override(resource, patterns, enabled);
  packages[index] = config;
  return packages;
}

async function change(cwd: string, id: string, enabled: boolean, version?: string) {
  const before = new SourceIndex();
  before.track(settingsPath);
  const original = readSettings();
  const current = await discoverSkills(cwd, original);
  if (version !== undefined && current.catalog.version !== version) throw new SkillError('SKILL_CHANGED');
  const entry = current.entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (enabled && !entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  const { resource } = entry;
  if (resource.enabled === enabled) return structuredClone(current.catalog);
  const next = original.getGlobalSettings();
  const packaged = resource.metadata.origin === 'package';
  if (packaged) next.packages = configurePackage(resource, original.getPackages(), enabled);
  else next.skills = override(resource, original.getSkillPaths(), enabled);

  const preview = await discoverSkills(cwd, sdk.SettingsManager.inMemory(next, { projectTrusted: false }));
  if (preview.otherResources !== current.otherResources || preview.entries.size !== current.entries.size ||
      preview.entries.get(id)?.info.enabled !== enabled || current.catalog.skills.some(other =>
        other.id !== id && preview.entries.get(other.id)?.info.enabled !== other.enabled)) throw new SkillError('SKILL_SETTINGS');

  if (!before.current() || !current.index.current() || !preview.index.current()) throw new SkillError('SKILL_CHANGED');
  replaceSettings(next, packaged ? 'packages' : 'skills');
  invalidateSkills();
  return structuredClone(preview.catalog);
}

async function transaction(cwd: string, id: string, enabled: boolean, version?: string) {
  let release;
  try { release = lockSync(settingsPath, { realpath: false }); }
  catch { throw new SkillError('SKILL_SETTINGS'); }
  try { return await change(cwd, id, enabled, version); }
  finally { release(); }
}

// User resources are shared across workspaces. One failed write must not poison the queue.
export function setSkillEnabled(cwd: string, id: string, enabled: boolean, version?: string) {
  const pending = writes.then(() => transaction(cwd, id, enabled, version));
  writes = pending.then(() => {}, () => {});
  return pending;
}
