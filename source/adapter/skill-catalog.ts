import type { ResolvedResource, SettingsManager, Skill } from '@earendil-works/pi-coding-agent';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';

const { sdk, agentDir } = await agentRuntime();
const settingsPath = join(agentDir, 'settings.json');

export type SkillInfo = {
  id: string;
  name: string;
  description: string;
  source: 'user' | 'package';
  location: string;
  enabled: boolean;
  manualOnly: boolean;
  status: 'available' | 'disabled' | 'conflict' | 'invalid';
  shadowedBy?: string;
};
export type SkillCatalog = {
  version: string;
  // Pi's enableSkillCommands controls suggestions, not explicit invocation.
  suggestCommands: boolean;
  skills: SkillInfo[];
  diagnostics: { id?: string; code: 'unavailable' | 'invalid' | 'warning' | 'conflict'; message: string }[];
};
export type SkillDetail = SkillInfo & { body: string };
export class SkillError extends Error {
  readonly code: 'NOT_FOUND' | 'SKILL_UNAVAILABLE' | 'SKILL_CHANGED' | 'SKILL_SETTINGS';
  constructor(code: SkillError['code']) {
    super(code);
    this.code = code;
  }
}

function local(path: string) {
  const name = relative(agentDir, path);
  return !!name && !isAbsolute(name) && name !== '..' && !name.startsWith(`..${sep}`) && realpathSync(path) === path;
}

// Check the whole path, not just the final component. Never accept a caller-supplied file name.
function fileInfo(path: string) {
  if (!local(path)) throw new SkillError('SKILL_UNAVAILABLE');
  const info = lstatSync(path, { bigint: true });
  if (!info.isFile() || info.nlink !== 1n) throw new SkillError('SKILL_UNAVAILABLE');
  return info;
}

function readLocal(path: string) {
  const info = fileInfo(path);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (opened.dev !== info.dev || opened.ino !== info.ino || opened.nlink !== 1n) throw new SkillError('SKILL_CHANGED');
    return readFileSync(fd, 'utf8');
  } finally { closeSync(fd); }
}

// File-backed SettingsManager takes a filesystem lock even for reads. Catalog queries must not.
function readSettings() {
  let raw: string | undefined;
  try {
    if (lstatSync(settingsPath, { throwIfNoEntry: false })) raw = readLocal(settingsPath);
  } catch { throw new SkillError('SKILL_SETTINGS'); }
  const settings = sdk.SettingsManager.fromStorage({ withLock(_scope, read) { read(raw); } }, { projectTrusted: false });
  const config = settings.getGlobalSettings();
  if (settings.drainErrors().length || (config.skills !== undefined &&
      (!Array.isArray(config.skills) || config.skills.some(item => typeof item !== 'string'))) ||
      (config.packages !== undefined && !Array.isArray(config.packages))) throw new SkillError('SKILL_SETTINGS');
  return settings;
}

async function resources(cwd: string, settings: SettingsManager, diagnostics: SkillCatalog['diagnostics']) {
  const unavailable = () => {
    diagnostics.push({ code: 'unavailable', message: 'Skill source missing or outside the agent directory' });
    return false;
  };
  const skills = settings.getSkillPaths().filter(entry => {
    if (/^[!+-]|[*?]/.test(entry)) return true;
    const path = entry.trim().replace(/^~(?=$|[\\/])/, () => join(agentDir, 'home'));
    try { return (!path.startsWith('file:') && local(resolve(agentDir, path))) || unavailable(); }
    catch { return unavailable(); }
  });
  // Resolve installed packages only. In particular, do not let Pi fall back to running `npm root -g`.
  const lookup = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager: settings });
  const packages = settings.getPackages().filter(pkg => {
    try {
      const source = typeof pkg === 'string' ? pkg : pkg.source;
      let path;
      if (source.startsWith('npm:')) {
        const name = /^((?:@[\w.-]+\/)?[\w.-]+)(?:@.+)?$/.exec(source.slice(4).trim())?.[1];
        if (!name) return unavailable();
        path = join(agentDir, 'npm', 'node_modules', name);
      } else path = lookup.getInstalledPath(source, 'user');
      return (path && local(path)) || unavailable();
    } catch { return unavailable(); }
  });
  const settingsManager = sdk.SettingsManager.inMemory({ skills, packages }, { projectTrusted: false });
  const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager });
  const resolved = await resolver.resolve(async () => 'skip' as const);
  return resolved.skills;
}

type Entry = { info: SkillInfo; resource: ResolvedResource; skill?: Skill };
export type SkillSnapshot = { catalog: SkillCatalog; entries: Map<string, Entry>; active: Skill[] };

export async function discoverSkills(cwd: string, settings = readSettings()): Promise<SkillSnapshot> {
  const diagnostics: SkillCatalog['diagnostics'] = [];
  const entries = new Map<string, Entry>();
  const winners = new Map<string, string>();
  const active: Skill[] = [];
  const revision = createHash('sha256');
  // Pi resolves priorities and path overrides first. Parse candidates separately so disabled and
  // shadowed skills remain manageable, without letting either suppress the first enabled match.
  for (const resource of await resources(cwd, settings, diagnostics)) {
    const path = resource.path;
    let stamp;
    try { stamp = fileInfo(path); }
    catch {
      diagnostics.push({ code: 'unavailable', message: 'Unreadable or linked skill file' });
      continue;
    }
    const location = relative(agentDir, path).split(sep).join('/');
    const id = createHash('sha256').update(location).digest('hex');
    revision.update(`${id}:${stamp.ino}:${stamp.ctimeNs}:${stamp.size};`);
    const loaded = sdk.loadSkills({ cwd, agentDir, skillPaths: [path], includeDefaults: false });
    const skill = loaded.skills[0];
    // Plain Markdown without skill metadata is not a broken skill.
    if (!skill && !loaded.diagnostics.length) continue;
    const info: SkillInfo = {
      id, location, name: skill?.name ?? '', description: skill?.description ?? '',
      source: resource.metadata.origin === 'package' ? 'package' : 'user',
      enabled: resource.enabled, manualOnly: skill?.disableModelInvocation ?? false,
      status: !skill ? 'invalid' : resource.enabled ? 'available' : 'disabled',
    };
    entries.set(id, { info, resource, skill });
    if (!skill) {
      diagnostics.push({ id, code: 'invalid', message: 'Invalid skill metadata or missing description' });
      continue;
    }
    for (const diagnostic of loaded.diagnostics) diagnostics.push({ id, code: 'warning', message: diagnostic.message });
    if (!resource.enabled) continue;
    const winner = winners.get(skill.name);
    if (winner) {
      info.status = 'conflict';
      info.shadowedBy = winner;
      diagnostics.push({ id, code: 'conflict', message: 'Another enabled skill has the same name' });
    } else {
      winners.set(skill.name, id);
      active.push(skill);
    }
  }
  const skills = Array.from(entries.values(), entry => entry.info);
  const suggestCommands = settings.getEnableSkillCommands();
  const version = revision.update(JSON.stringify({ suggestCommands, skills, diagnostics })).digest('hex');
  return { catalog: { version, suggestCommands, skills, diagnostics }, entries, active };
}

export function skillBody(skill: Skill) {
  try {
    const { frontmatter, body } = sdk.parseFrontmatter(readLocal(skill.filePath));
    const name = typeof frontmatter.name === 'string' && frontmatter.name ? frontmatter.name : basename(skill.baseDir);
    if (name !== skill.name || frontmatter.description !== skill.description ||
        (frontmatter['disable-model-invocation'] === true) !== skill.disableModelInvocation) throw new SkillError('SKILL_CHANGED');
    return body.trim();
  } catch (error) {
    if (error instanceof SkillError) throw error;
    throw new SkillError('SKILL_UNAVAILABLE');
  }
}
