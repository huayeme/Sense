import type { LoadSkillsResult, ResolvedResource, SettingsManager } from '@earendil-works/pi-coding-agent';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { i18n } from './i18n.ts';

const { sdk, agentDir } = await agentRuntime();

// Sense's agent directory is also its isolated Pi home. Keep the same boundary
// for configured resources, extension skills and reads of a skill's instructions.
function local(path: string) {
  try {
    const name = relative(agentDir, realpathSync(path));
    return !isAbsolute(name) && name !== '..' && !name.startsWith(`..${sep}`);
  } catch { return false; }
}

export function localSkills({ skills, diagnostics }: LoadSkillsResult) {
  return { skills: skills.filter(skill => local(skill.filePath)), diagnostics };
}

// pi config lists paths (including disabled resources). Only the session loader
// knows the effective commands, their precedence and extension contributions.
async function resources(cwd: string, settingsManager: SettingsManager) {
  const manager = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager });
  const result = await manager.resolve(async () => 'skip' as const);
  return result.skills.filter(item => local(item.path));
}

export async function getSkillCatalog(cwd: string, settings: SettingsManager) {
  const skills = (await resources(cwd, settings)).map(({ path, enabled, metadata }) => ({
    path, enabled, source: metadata.source, scope: metadata.scope, origin: metadata.origin,
  }));
  return { skills, suggestCommands: settings.getEnableSkillCommands() };
}

export type SkillCatalog = Awaited<ReturnType<typeof getSkillCatalog>>;
export type SkillInfo = SkillCatalog['skills'][number];

export function loadedSkills(result: LoadSkillsResult) {
  const skills = result.skills.map(({ name, description, filePath, disableModelInvocation }) => ({
    name, description, path: filePath, manualOnly: disableModelInvocation,
  }));
  return { skills, diagnostics: structuredClone(result.diagnostics) };
}

export type LoadedSkills = ReturnType<typeof loadedSkills>;

export async function skillDetail(catalog: LoadedSkills, path: string) {
  const skill = catalog.skills.find(item => item.path === path);
  if (!skill || !local(path)) return null;
  return { ...skill, body: sdk.stripFrontmatter(await readFile(path, 'utf8')) };
}

export type SkillDetail = NonNullable<Awaited<ReturnType<typeof skillDetail>>>;

// Pi's +path/-path overrides are relative to the resource's own configuration root.
function toggle(item: ResolvedResource, patterns: string[], enabled: boolean) {
  const key = relative(item.metadata.baseDir ?? agentDir, item.path).split(sep).join('/');
  const targets = [key, item.path.split(sep).join('/')];
  const next = patterns.filter(rule => !/^[!+-]/.test(rule) || !targets.includes(rule.slice(1).split(sep).join('/')));
  return [...next, `${enabled ? '+' : '-'}${key}`];
}

export async function setSkillEnabled(cwd: string, settings: SettingsManager, path: string, enabled: boolean) {
  const item = (await resources(cwd, settings)).find(resource => resource.path === path);
  if (!item) return null;
  if (item.enabled !== enabled) {
    if (item.metadata.origin === 'package') {
      const packages = settings.getPackages();
      const index = packages.findIndex(pkg => (typeof pkg === 'string' ? pkg : pkg.source) === item.metadata.source);
      if (index < 0) return null;
      const pkg = packages[index];
      const patterns = typeof pkg === 'string' ? undefined : pkg.skills;
      // An empty package filter disables every skill. Keep the others off.
      const skills = toggle(item, patterns?.length === 0 ? ['!**'] : patterns ?? [], enabled);
      packages[index] = typeof pkg === 'string' ? { source: pkg, skills } : { ...pkg, skills };
      settings.setPackages(packages);
    } else {
      settings.setSkillPaths(toggle(item, settings.getSkillPaths(), enabled));
    }
    await settings.flush();
    if (settings.drainErrors().length) throw new Error(i18n.errors.settingsFailed);
  }
  return getSkillCatalog(cwd, settings);
}
