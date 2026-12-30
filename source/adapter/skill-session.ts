import type { AgentSession } from '@earendil-works/pi-coding-agent';
import { buildCatalog, detail, unavailable, type SkillCatalog, type SkillSnapshot as Snapshot } from './skill-catalog.ts';
import { readSkills } from './skill-config.ts';
import { extensionResources, SkillError, SourceIndex, type ExtensionPaths } from './skill-sources.ts';

// Declarations belong to this session only. Passive reads never run extensions.
export async function sessionSkills(cwd: string, session: AgentSession) {
  let sources: ExtensionPaths = { paths: [], failed: false };
  let shared: Snapshot | undefined;
  let merged: Snapshot | undefined;
  let turn: Snapshot | undefined;
  let closed = false;
  let refreshing: Promise<void> | undefined;

  function clear() {
    merged?.index.dispose();
    merged = shared = undefined;
  }
  async function discover(reason: 'startup' | 'reload') {
    const runner = session.extensionRunner;
    const next: ExtensionPaths = { paths: [], failed: false };
    if (runner.hasHandlers('resources_discover')) {
      const off = runner.onError(error => { if (error.event === 'resources_discover') next.failed = true; });
      try { next.paths = (await runner.emitResourcesDiscover(cwd, reason)).skillPaths; }
      catch { next.failed = true; }
      finally { off(); }
    }
    if (closed) throw new SkillError('SKILL_UNAVAILABLE');
    if (JSON.stringify(next) !== JSON.stringify(sources)) clear();
    sources = next;
  }
  await discover('startup');

  async function snapshot(refresh = false) {
    if (turn) return turn;
    if (refresh && !refreshing) {
      clear();
      refreshing = discover('reload').finally(() => { refreshing = undefined; });
    }
    if (refreshing) await refreshing;
    const base = await readSkills(cwd, refresh);
    if (closed) throw new SkillError('SKILL_UNAVAILABLE');
    if (!sources.paths.length && !sources.failed) return base;
    if (merged && shared === base && merged.index.fresh()) return merged;
    const index = new SourceIndex();
    const diagnostics = [...base.catalog.diagnostics];
    const extra = extensionResources(cwd, sources, base.patterns, index, () => diagnostics.push(unavailable()));
    const result = buildCatalog(cwd, {
      resources: extra, index, diagnostics, paths: base.paths, otherResources: base.otherResources,
      suggestCommands: base.catalog.suggestCommands, patterns: base.patterns,
    }, merged, base);
    index.observe();
    if (!index.current() || !base.index.fresh()) {
      index.dispose();
      throw new SkillError('SKILL_CHANGED');
    }
    clear();
    shared = base;
    merged = result;
    return result;
  }

  return {
    async catalog(refresh = false): Promise<SkillCatalog> { return structuredClone((await snapshot(refresh)).catalog); },
    async skill(id: string) { return detail(await snapshot(), id); },
    async begin(explicit: boolean) {
      try {
        // Declarations can change without a single public file changing. Reconcile
        // them at the turn boundary, reusing the parsed files when paths are stable.
        if (refreshing) await refreshing;
        else await discover('reload');
        turn = await snapshot();
      } catch (error) {
        turn = undefined;
        if (explicit) throw error instanceof SkillError ? error : new SkillError('SKILL_UNAVAILABLE');
      }
      return turn?.active ?? [];
    },
    end() { turn = undefined; },
    close() {
      closed = true;
      clear();
      sources = { paths: [], failed: false };
      turn = undefined;
    },
  };
}
