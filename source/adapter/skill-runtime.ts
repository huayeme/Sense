import type { AgentSession, Skill } from '@earendil-works/pi-coding-agent';
import { agentRuntime } from './runtime.ts';
import { registerPaths, skillBody, type ExtensionPaths, type SkillDetail } from './skill-catalog.ts';
import { SkillError } from './skill-sources.ts';
import { readSkills } from './skill-config.ts';

const { sdk } = await agentRuntime();

export async function getSkillCatalog(cwd: string) {
  return (await readSkills(cwd)).catalog;
}

export async function getSkill(cwd: string, id: string): Promise<SkillDetail> {
  const entry = (await readSkills(cwd)).entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (!entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  return { ...entry.info, body: skillBody(entry.skill) };
}

// The command list, Pi's native expander and the model must see the same per-turn snapshot.
export class SkillLoader extends sdk.DefaultResourceLoader {
  active: Skill[] = [];
  override getSkills() { return { skills: this.active, diagnostics: [] }; }
}

function command(text: string) {
  // Sense prepends a single normalized quote. A command inside the quote is just text.
  const match = /^(?:(> [^\r\n]+)\r?\n\r?\n)?\/skill:([^\s]*)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) return;
  const [, quote, name, args] = match;
  const request = [quote, args?.trim()].filter(Boolean).join('\n\n');
  // Pi splits the command at a literal space, including for attachment-only requests.
  return { name, input: `/skill:${name}${request ? ` ${request}` : ''}` };
}

export function sessionSkills(cwd: string) {
  const sources: ExtensionPaths = { paths: [], failed: false };
  let unregister: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  let expected: Skill | undefined;
  let failure: SkillError | undefined;
  let started = false;
  let expanded = false;

  return {
    async prepare(session: AgentSession, loader: SkillLoader, text: string) {
      const runner = session.extensionRunner;
      if (runner.hasHandlers('resources_discover')) {
        sources.failed = false;
        const off = runner.onError(error => { if (error.event === 'resources_discover') sources.failed = true; });
        try {
          const result = await runner.emitResourcesDiscover(cwd, unregister ? 'reload' : 'startup');
          sources.paths = result.skillPaths.map(({ path, extensionPath }) => ({ path, extensionPath }));
          unregister ??= registerPaths(cwd, sources);
        } finally { off(); }
      } else if (unregister) {
        unregister();
        unregister = undefined;
        sources.paths = [];
        sources.failed = false;
      }
      loader.active = (await readSkills(cwd, sources)).active;
      const request = command(text);
      if (!request) return { explicit: false, input: text };
      expected = loader.active.find(skill => skill.name === request.name);
      if (!expected) throw new SkillError('SKILL_UNAVAILABLE');
      // Do not let a namesake extension command consume a skill request before the input event.
      if (runner.getCommand(`skill:${request.name}`)) throw new SkillError('SKILL_CONFLICT');
      unsubscribe = runner.onError(error => {
        if (error.event === 'input') failure = new SkillError('SKILL_INTERRUPTED');
        // Pi 1.11 emits this synchronously before falling back to sending the raw command.
        if (error.event === 'skill_expansion') throw new SkillError('SKILL_UNAVAILABLE');
      });
      return { explicit: true, input: request.input };
    },
    // This inline handler runs after installed input handlers, immediately before native expansion.
    input(text: string) {
      const request = command(text);
      if (!expected && !request) return { action: 'continue' as const };
      try {
        if (!expected || !request || failure || request.name !== expected.name) throw new SkillError('SKILL_INTERRUPTED');
        if (!skillBody(expected)) throw new SkillError('SKILL_UNAVAILABLE');
        return { action: 'transform' as const, text: request.input };
      } catch (error) {
        failure = error instanceof SkillError ? error : new SkillError('SKILL_UNAVAILABLE');
        return { action: 'handled' as const };
      }
    },
    beforeStart(prompt: string) {
      if (!expected) return;
      const block = sdk.parseSkillBlock(prompt);
      expanded = !!block && block.name === expected.name && block.location === expected.filePath;
    },
    preflight(result: string) {
      if (result === 'started') started = true;
      else if (expected) failure ??= new SkillError('SKILL_INTERRUPTED');
    },
    acceptsMessage() { return started && expanded && !failure; },
    assertDelivered(receivedUserMessage: boolean, receivedAssistantMessage: boolean) {
      if (failure) throw failure;
      if (expected && (!expanded || !started || !receivedUserMessage || !receivedAssistantMessage)) {
        throw new SkillError('SKILL_INTERRUPTED');
      }
    },
    finish() {
      unsubscribe?.();
      unsubscribe = undefined;
      expected = undefined;
      failure = undefined;
      started = false;
      expanded = false;
    },
    close() { unregister?.(); },
  };
}
