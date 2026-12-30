import type { PackageSource, ResolvedResource } from '@earendil-works/pi-coding-agent';
import { basename, dirname, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { discoverSkills, SkillError } from './skill-catalog.ts';

const { sdk, agentDir } = await agentRuntime();
let writes = Promise.resolve();

// Pi applies !globs, then +exact, then -exact. Keep unrelated rules and package filters intact.
function override(resource: ResolvedResource, patterns: string[], enabled: boolean) {
  const base = resource.metadata.baseDir ?? agentDir;
  const path = resource.path;
  const targets = [path];
  if (basename(path) === 'SKILL.md') targets.push(dirname(path));
  const keys = targets.flatMap(file => [file, relative(base, file)]).map(file => file.split(sep).join('/'));
  const next = patterns.filter(pattern => !/^[+-]/.test(pattern) ||
    !keys.includes(pattern.slice(1).replace(/^\.([\\/])/, '').split(sep).join('/')));
  // agent/skills and home/.agents/skills share the same relative patterns but not the same files.
  const key = resource.metadata.origin === 'package' ? relative(base, path) : path;
  next.push(`${enabled ? '+' : '-'}${key.split(sep).join('/')}`);
  return next;
}

async function change(cwd: string, id: string, enabled: boolean, version?: string) {
  const current = await discoverSkills(cwd);
  if (version !== undefined && current.catalog.version !== version) throw new SkillError('SKILL_CHANGED');
  const entry = current.entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (enabled && !entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  const { resource } = entry;
  if (resource.enabled === enabled) return current.catalog;
  const settings = sdk.SettingsManager.create(cwd, agentDir, { projectTrusted: false });
  if (settings.drainErrors().length) throw new SkillError('SKILL_SETTINGS');
  const next = settings.getGlobalSettings();
  const packaged = resource.metadata.origin === 'package';
  if (packaged) {
    const packages = settings.getPackages();
    const index = packages.findIndex(pkg => (typeof pkg === 'string' ? pkg : pkg.source) === resource.metadata.source);
    if (index < 0) throw new SkillError('SKILL_CHANGED');
    const pkg = packages[index];
    const config: Exclude<PackageSource, string> = typeof pkg === 'string' ? { source: pkg } : pkg;
    // In Pi an empty package list means none, not all. Keep siblings disabled on first enable.
    const patterns = config.skills?.length === 0 ? ['!**'] : config.skills ?? [];
    packages[index] = { ...config, skills: override(resource, patterns, enabled) };
    next.packages = packages;
  } else next.skills = override(resource, settings.getSkillPaths(), enabled);

  // Resolve the proposed settings before saving: a shared path pattern must not toggle siblings.
  const preview = await discoverSkills(cwd, sdk.SettingsManager.inMemory(next, { projectTrusted: false }));
  if (preview.entries.get(id)?.info.enabled !== enabled || current.catalog.skills.some(other =>
    other.id !== id && preview.entries.get(other.id)?.info.enabled !== other.enabled)) throw new SkillError('SKILL_SETTINGS');
  if (packaged && next.packages) settings.setPackages(next.packages);
  else if (!packaged && next.skills) settings.setSkillPaths(next.skills);
  else throw new SkillError('SKILL_SETTINGS');
  await settings.flush();
  if (settings.drainErrors().length) throw new SkillError('SKILL_SETTINGS');
  const saved = await discoverSkills(cwd);
  if (saved.entries.get(id)?.info.enabled !== enabled) throw new SkillError('SKILL_SETTINGS');
  return saved.catalog;
}

// User resources are shared across workspaces. One failed write must not poison the queue.
export function setSkillEnabled(cwd: string, id: string, enabled: boolean, version?: string) {
  const pending = writes.then(() => change(cwd, id, enabled, version));
  writes = pending.then(() => {}, () => {});
  return pending;
}
