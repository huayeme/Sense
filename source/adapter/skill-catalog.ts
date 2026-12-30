import type { ResolvedPaths, ResolvedResource, Skill } from '@earendil-works/pi-coding-agent';
import { createHash } from 'node:crypto';
import { basename, relative, sep } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { fileInfo, readLocal, readSettings, resolveSources, settingsPath, SkillError, SourceIndex } from './skill-sources.ts';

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

type Entry = { info: SkillInfo; resource: ResolvedResource; skill?: Skill; warnings?: string[] };
const revisions = new WeakMap<Skill, string>();
function fileRevision(info: ReturnType<typeof fileInfo>) {
  return `${info.dev}:${info.ino}:${info.ctimeNs}:${info.size}`;
}
export type SkillSnapshot = {
  catalog: SkillCatalog;
  entries: Map<string, Entry>;
  active: Skill[];
  paths: ResolvedPaths;
  otherResources: string;
  patterns: string[];
  index: SourceIndex;
};

// Public and session catalogs share one priority/diagnostics algorithm. Extending a
// snapshot never mutates its entries, including when two sessions disagree on a name.
type CatalogInput = Pick<SkillSnapshot, 'patterns' | 'otherResources' | 'index' | 'paths'> &
  Pick<SkillCatalog, 'diagnostics' | 'suggestCommands'> & { resources: ResolvedResource[] };

export function buildCatalog(cwd: string, input: CatalogInput, previous?: SkillSnapshot, base?: SkillSnapshot): SkillSnapshot {
  const { resources, index, diagnostics, suggestCommands, patterns, otherResources } = input;
  const entries = new Map(base?.entries);
  const winners = new Map<string, string>();
  const active: Skill[] = base ? [...base.active] : [];
  const revision = createHash('sha256');
  if (base) {
    revision.update(base.catalog.version);
    for (const { info } of entries.values()) if (info.status === 'available') winners.set(info.name, info.id);
  }
  for (const resource of resources) {
    const path = resource.path;
    const location = relative(agentDir, path).split(sep).join('/');
    const id = createHash('sha256').update(process.platform === 'win32' ? location.toLowerCase() : location).digest('hex');
    if (entries.has(id)) continue;
    let stamp;
    try { index.track(path); stamp = fileInfo(path); }
    catch { diagnostics.push(unavailable()); continue; }
    const fingerprint = fileRevision(stamp);
    const prior = previous?.entries.get(id);
    const reuse = prior?.skill && revisions.get(prior.skill) === fingerprint && prior.skill.filePath === path;
    const loaded = reuse ? undefined : sdk.loadSkills({ cwd, agentDir, skillPaths: [path], includeDefaults: false });
    const skill = reuse && prior?.skill ? { ...prior.skill } : loaded?.skills[0];
    if (!skill && !loaded?.diagnostics.length) continue;
    revision.update(`${id}:${fingerprint};`);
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
    revisions.set(skill, fingerprint);
    try {
      if (!reuse && !skillBody(skill)) throw new SkillError('SKILL_UNAVAILABLE');
    } catch {
      info.status = 'invalid';
      diagnostics.push({ id, code: 'invalid', message: 'Empty, unreadable or changed skill instructions' });
      continue;
    }
    entry.warnings = loaded ? loaded.diagnostics.map(item => item.message) : prior?.warnings;
    for (const message of entry.warnings ?? []) diagnostics.push({ id, code: 'warning', message });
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
  const version = revision.update(JSON.stringify({ suggestCommands, skills, diagnostics })).digest('hex');
  const catalog: SkillCatalog = { version, suggestCommands, skills, diagnostics };
  return { catalog, entries, active, otherResources, patterns, index, paths: input.paths };
}

export function unavailable(): SkillCatalog['diagnostics'][number] {
  return { code: 'unavailable', message: 'Unreadable or unsafe skill source' };
}

export async function discoverSkills(cwd: string, settings?: ReturnType<typeof readSettings>, previous?: SkillSnapshot) {
  const index = new SourceIndex();
  index.track(settingsPath);
  settings ??= readSettings();
  const diagnostics: SkillCatalog['diagnostics'] = [];
  const resolved = await resolveSources(cwd, settings, index, () => diagnostics.push(unavailable()));
  const snapshot = buildCatalog(cwd, {
    resources: resolved.paths.skills, paths: resolved.paths, index, diagnostics, otherResources: resolved.otherResources,
    suggestCommands: settings.getEnableSkillCommands(), patterns: settings.getSkillPaths(),
  }, previous);
  if (!index.current()) throw new SkillError('SKILL_CHANGED');
  return snapshot;
}

// Replace, don't mutate: a send that already acquired a snapshot keeps it until it finishes.
const cache = new Map<string, Promise<SkillSnapshot>>();
function evict(cwd: string) {
  const pending = cache.get(cwd);
  cache.delete(cwd);
  void pending?.then(snapshot => snapshot.index.dispose(), () => {});
}
export function invalidateSkills() { for (const cwd of cache.keys()) evict(cwd); }

export async function publicSnapshot(cwd: string, refresh = false): Promise<SkillSnapshot> {
  if (refresh) evict(cwd);
  for (;;) {
    const cached = cache.get(cwd);
    let previous: SkillSnapshot | undefined;
    if (cached) {
      const current = await cached;
      if (cache.get(cwd) !== cached) continue;
      if (current.index.fresh()) return current;
      current.index.dispose();
      previous = current;
      cache.delete(cwd);
    }
    const pending = discoverSkills(cwd, undefined, previous);
    cache.set(cwd, pending);
    try {
      const result = await pending;
      if (cache.get(cwd) === pending) {
        result.index.observe();
        if (!result.index.current()) {
          result.index.dispose();
          throw new SkillError('SKILL_CHANGED');
        }
        return result;
      }
    } catch (error) {
      if (cache.get(cwd) === pending) cache.delete(cwd);
      throw error;
    }
  }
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

export function detail(snapshot: SkillSnapshot, id: string): SkillDetail {
  const entry = snapshot.entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (!entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  return { ...entry.info, body: skillBody(entry.skill) };
}
