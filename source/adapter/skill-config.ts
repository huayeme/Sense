import type { LoadSkillsResult, SettingsManager } from '@earendil-works/pi-coding-agent';
import { relative } from 'node:path';
import { readFile } from 'node:fs/promises';
import { agentRuntime } from './runtime.ts';
import { i18n } from './i18n.ts';

const { sdk, agentDir } = await agentRuntime();

// pi config lists resources, including disabled ones. The session loader resolves
// names, collisions and extension contributions separately.
async function resolveSkills(cwd: string, settings: SettingsManager) {
  const manager = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: settings });
  const result = await manager.resolve(async () => 'skip' as const);
  return result.skills;
}

export async function getSkillCatalog(cwd: string, settings: SettingsManager) {
  const resources = await resolveSkills(cwd, settings);
  const skills = resources.map(({ path, enabled, metadata }) => ({
    path, enabled, source: metadata.source, scope: metadata.scope, origin: metadata.origin,
  }));
  return { skills, paths: settings.getSkillPaths(), suggestCommands: settings.getEnableSkillCommands() };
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
  if (!skill) return null;
  return { ...skill, body: sdk.stripFrontmatter(await readFile(path, 'utf8')) };
}

export type SkillDetail = NonNullable<Awaited<ReturnType<typeof skillDetail>>>;

// Pass Pi's settings through verbatim. Only Pi interprets resource patterns.
export async function setSkillPaths(cwd: string, settings: SettingsManager, paths: string[]) {
  settings.setSkillPaths(paths);
  return save(cwd, settings);
}

// Adapt a discovered resource to pi config's exact +/- entry. Pi resolves all
// globs, precedence, package manifests and collisions, including after a write.
export async function setSkillEnabled(cwd: string, settings: SettingsManager, path: string, enabled: boolean) {
  const resource = (await resolveSkills(cwd, settings)).find(item => item.path === path);
  if (!resource || resource.metadata.scope !== 'user') return null;
  const { metadata } = resource;
  const target = relative(metadata.baseDir ?? agentDir, path);
  const update = (entries: string[] = []) => [
    ...entries.filter(entry => entry.replace(/^[!+-]/, '') !== target),
    `${enabled ? '+' : '-'}${target}`,
  ];
  if (metadata.origin === 'top-level') return setSkillPaths(cwd, settings, update(settings.getSkillPaths()));
  const packages = settings.getPackages();
  const index = packages.findIndex(pkg => (typeof pkg === 'string' ? pkg : pkg.source) === metadata.source);
  if (index < 0) return null;
  const source = packages[index];
  const pkg = typeof source === 'string' ? { source } : source;
  packages[index] = { ...pkg, skills: update(pkg.skills) };
  settings.setPackages(packages);
  return save(cwd, settings);
}

async function save(cwd: string, settings: SettingsManager) {
  await settings.flush();
  if (settings.drainErrors().length) throw new Error(i18n.errors.settingsFailed);
  return getSkillCatalog(cwd, settings);
}
