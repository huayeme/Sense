import type { AgentSession } from '@earendil-works/pi-coding-agent';
import { buildCatalog, unavailable, type SkillCatalog, type SkillSnapshot as Snapshot } from './skill-catalog.ts';
import { readSkills } from './skill-config.ts';
import { extensionResources, SkillError, SourceIndex, type ExtensionPaths } from './skill-sources.ts';

// Declarations belong to this session only. Reads never execute extension code.
export async function sessionSkills(cwd: string, session: AgentSession) {
  let sources: ExtensionPaths = { paths: [], failed: false };
  let shared: Snapshot | undefined;
  let lastSend: Snapshot | undefined;
  let merged: Snapshot | undefined;
  let turn: Snapshot | undefined;
  let closed = false;

  async function discover(reason: 'startup' | 'reload') {
    const runner = session.extensionRunner;
    if (!runner.hasHandlers('resources_discover')) return;
    const next: ExtensionPaths = { paths: [], failed: false };
    const off = runner.onError(error => { if (error.event === 'resources_discover') next.failed = true; });
    try { next.paths = (await runner.emitResourcesDiscover(cwd, reason)).skillPaths; }
    catch { next.failed = true; }
    finally { off(); }
    sources = next;
    merged = undefined;
  }
  await discover('startup');

  async function snapshot(sending: boolean) {
    const base = await readSkills(cwd);
    if (closed) throw new SkillError('SKILL_UNAVAILABLE');
    if (sending && lastSend && lastSend !== base) await discover('reload');
    if (sending) lastSend = base;
    if (!sources.paths.length && !sources.failed) {
      return base;
    }
    if (merged && shared === base && merged.index.current()) return merged;
    const index = new SourceIndex();
    const diagnostics = [...base.catalog.diagnostics];
    const extra = extensionResources(cwd, sources, base.patterns, index, () => diagnostics.push(unavailable()));
    const result = buildCatalog(cwd, {
      resources: extra, index, diagnostics, otherResources: base.otherResources,
      suggestCommands: base.catalog.suggestCommands, patterns: base.patterns,
    }, merged, base);
    if (!index.current() || !base.index.current()) throw new SkillError('SKILL_CHANGED');
    shared = base;
    merged = result;
    return result;
  }

  return {
    async catalog(): Promise<SkillCatalog> { return structuredClone((turn ?? await snapshot(false)).catalog); },
    async begin(explicit: boolean) {
      try { turn = await snapshot(true); }
      catch (error) {
        // A failed refresh cannot authorize even a previously enabled skill.
        turn = undefined;
        if (explicit) throw error instanceof SkillError ? error : new SkillError('SKILL_UNAVAILABLE');
      }
      return turn?.active ?? [];
    },
    end() { turn = undefined; },
    close() {
      closed = true;
      sources = { paths: [], failed: false };
      lastSend = shared = merged = turn = undefined;
    },
  };
}
