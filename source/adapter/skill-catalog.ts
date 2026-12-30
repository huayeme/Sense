import type { ResolvedResource, Skill } from '@earendil-works/pi-coding-agent';
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { basename, dirname, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { fileInfo, guardTree, localPath, readLocal, readSettings, resourceSettings, SkillError } from './skill-sources.ts';

const { sdk, agentDir } = await agentRuntime();

export type SkillInfo = {
  id: string;
  name: string;
  description: string;
  source: 'user' | 'package' | 'extension';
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
export type ExtensionPaths = { paths: { path: string; extensionPath: string }[]; failed: boolean };

// Only a live session may run resources_discover. A query reads its last declarations, never
// constructs an agent, loads an extension, or transfers another session's skills to a send.
const sessions = new Map<string, Set<ExtensionPaths>>();
export function registerPaths(cwd: string, sources: ExtensionPaths) {
  const live = sessions.get(cwd) ?? new Set<ExtensionPaths>();
  sessions.set(cwd, live);
  live.add(sources);
  return () => {
    live.delete(sources);
    if (!live.size) sessions.delete(cwd);
  };
}

export function knownPaths(cwd: string): ExtensionPaths {
  const live = [...(sessions.get(cwd) ?? [])];
  return { paths: live.flatMap(item => item.paths), failed: live.some(item => item.failed) };
}

function extensionResources(cwd: string, sources: ExtensionPaths, patterns: string[], unavailable: () => void) {
  const result: ResolvedResource[] = [];
  if (sources.failed) unavailable();
  for (const { path, extensionPath } of sources.paths) {
    try {
      const root = localPath(path, cwd);
      guardTree(root);
      const source = `extension:${basename(extensionPath)}`;
      let files = [root];
      if (lstatSync(root).isDirectory()) {
        const loaded = sdk.loadSkillsFromDir({ dir: root, source });
        files = [...new Set([...loaded.skills.map(item => item.filePath), ...loaded.diagnostics.flatMap(d => d.path ? [d.path] : [])])];
      }
      for (const file of files) {
        result.push({ path: file, enabled: !patterns.includes(`-${file.split(sep).join('/')}`),
          metadata: { source, scope: 'temporary', origin: 'top-level', baseDir: dirname(extensionPath) } });
      }
    } catch { unavailable(); }
  }
  return result;
}

type Entry = { info: SkillInfo; resource: ResolvedResource; skill?: Skill };
const revisions = new WeakMap<Skill, string>();
function fileRevision(info: ReturnType<typeof fileInfo>) {
  return `${info.dev}:${info.ino}:${info.ctimeNs}:${info.size}`;
}
export async function discoverSkills(cwd: string, sources = knownPaths(cwd), settings = readSettings()) {
  const diagnostics: SkillCatalog['diagnostics'] = [];
  const unavailable = () => { diagnostics.push({ code: 'unavailable', message: 'Unreadable or unsafe skill source' }); };
  const settingsManager = resourceSettings(cwd, settings, unavailable);
  const resolver = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager });
  const resolved = await resolver.resolve(async () => { unavailable(); return 'skip' as const; });
  const extra = extensionResources(cwd, sources, settings.getSkillPaths(), unavailable);
  const entries = new Map<string, Entry>();
  const winners = new Map<string, string>();
  const active: Skill[] = [];
  const revision = createHash('sha256');
  // Resolve path priority before name collisions. An extension cannot revive a disabled file.
  for (const resource of [...resolved.skills, ...extra]) {
    const path = resource.path;
    const location = relative(agentDir, path).split(sep).join('/');
    const id = createHash('sha256').update(process.platform === 'win32' ? location.toLowerCase() : location).digest('hex');
    if (entries.has(id)) continue;
    let stamp;
    try { stamp = fileInfo(path); }
    catch { unavailable(); continue; }
    const loaded = sdk.loadSkills({ cwd, agentDir, skillPaths: [path], includeDefaults: false });
    const skill = loaded.skills[0];
    if (!skill && !loaded.diagnostics.length) continue;
    revision.update(`${id}:${fileRevision(stamp)};`);
    const { source, scope, origin, baseDir } = resource.metadata;
    const info: SkillInfo = {
      id, location, name: skill?.name ?? '', description: skill?.description ?? '',
      source: scope === 'temporary' ? 'extension' : origin === 'package' ? 'package' : 'user',
      enabled: resource.enabled, manualOnly: skill?.disableModelInvocation ?? false,
      status: resource.enabled ? 'available' : 'disabled',
    };
    const entry: Entry = { info, resource };
    entries.set(id, entry);
    if (!skill || /[\s"<>\x00-\x1f]/.test(skill.name) || /["<>\r\n]/.test(path)) {
      info.status = 'invalid';
      diagnostics.push({ id, code: 'invalid', message: 'Invalid skill metadata, name or path' });
      continue;
    }
    revisions.set(skill, fileRevision(stamp));
    try {
      if (!skillBody(skill)) throw new SkillError('SKILL_UNAVAILABLE');
    } catch {
      info.status = 'invalid';
      diagnostics.push({ id, code: 'invalid', message: 'Empty, unreadable or changed skill instructions' });
      continue;
    }
    for (const diagnostic of loaded.diagnostics) diagnostics.push({ id, code: 'warning', message: diagnostic.message });
    skill.sourceInfo = sdk.createSyntheticSourceInfo(path, { source, scope, origin, baseDir });
    entry.skill = skill;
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
  const catalog: SkillCatalog = { version, suggestCommands, skills, diagnostics };
  const otherResources = JSON.stringify([resolved.extensions, resolved.prompts, resolved.themes]
    .map(group => group.filter(item => item.enabled).map(item => item.path)));
  return { catalog, entries, active, otherResources };
}

export function skillBody(skill: Skill) {
  try {
    const { frontmatter, body } = sdk.parseFrontmatter(readLocal(skill.filePath));
    if (revisions.get(skill) !== fileRevision(fileInfo(skill.filePath))) throw new SkillError('SKILL_CHANGED');
    const name = typeof frontmatter.name === 'string' && frontmatter.name ? frontmatter.name : basename(skill.baseDir);
    if (name !== skill.name || frontmatter.description !== skill.description ||
        (frontmatter['disable-model-invocation'] === true) !== skill.disableModelInvocation) throw new SkillError('SKILL_CHANGED');
    return body.trim();
  } catch (error) {
    if (error instanceof SkillError) throw error;
    throw new SkillError('SKILL_UNAVAILABLE');
  }
}
