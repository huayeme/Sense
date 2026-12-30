import type { PackageSource, ResolvedResource } from '@earendil-works/pi-coding-agent';
import { basename, dirname, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { discoverSkills, knownPaths, type ExtensionPaths } from './skill-catalog.ts';
import { localPath, packageManifest, readSettings, SkillError } from './skill-sources.ts';

const { sdk, agentDir } = await agentRuntime();
let writes = Promise.resolve();

export async function readSkills(cwd: string, sources?: ExtensionPaths) {
  await writes;
  return discoverSkills(cwd, sources);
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
  const sources = knownPaths(cwd);
  const original = readSettings();
  const current = await discoverSkills(cwd, sources, original);
  if (version !== undefined && current.catalog.version !== version) throw new SkillError('SKILL_CHANGED');
  const entry = current.entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (enabled && !entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  const { resource } = entry;
  if (resource.enabled === enabled) return current.catalog;
  const next = original.getGlobalSettings();
  const packaged = resource.metadata.origin === 'package';
  if (packaged) next.packages = configurePackage(resource, original.getPackages(), enabled);
  else next.skills = override(resource, original.getSkillPaths(), enabled);

  const preview = await discoverSkills(cwd, sources, sdk.SettingsManager.inMemory(next, { projectTrusted: false }));
  if (preview.otherResources !== current.otherResources || preview.entries.size !== current.entries.size ||
      preview.entries.get(id)?.info.enabled !== enabled || current.catalog.skills.some(other =>
        other.id !== id && preview.entries.get(other.id)?.info.enabled !== other.enabled)) throw new SkillError('SKILL_SETTINGS');

  // No await between re-reading the mutable fields and scheduling the field-scoped Pi write.
  const latest = readSettings();
  const settings = sdk.SettingsManager.create(cwd, agentDir, { projectTrusted: false });
  if (settings.drainErrors().length) throw new SkillError('SKILL_SETTINGS');
  for (const candidate of [latest, settings]) {
    if (JSON.stringify(candidate.getSkillPaths()) !== JSON.stringify(original.getSkillPaths()) ||
        JSON.stringify(candidate.getPackages()) !== JSON.stringify(original.getPackages())) throw new SkillError('SKILL_CHANGED');
  }
  if (packaged && next.packages) settings.setPackages(next.packages);
  else if (!packaged && next.skills) settings.setSkillPaths(next.skills);
  else throw new SkillError('SKILL_SETTINGS');
  await settings.flush();
  if (settings.drainErrors().length) throw new SkillError('SKILL_SETTINGS');
  const saved = await discoverSkills(cwd, sources);
  if (saved.otherResources !== preview.otherResources || saved.entries.get(id)?.info.enabled !== enabled) throw new SkillError('SKILL_CHANGED');
  return saved.catalog;
}

// User resources are shared across workspaces. One failed write must not poison the queue.
export function setSkillEnabled(cwd: string, id: string, enabled: boolean, version?: string) {
  const pending = writes.then(() => change(cwd, id, enabled, version));
  writes = pending.then(() => {}, () => {});
  return pending;
}
