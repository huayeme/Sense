import { discoverSkills, skillBody, SkillError, type SkillDetail, type SkillSnapshot } from './skill-catalog.ts';

// A snapshot belongs to one send. Concurrent readers can share discovery, but a subsequent
// send observes file edits and configuration changes without reloading extensions or providers.
const pending = new Map<string, Promise<SkillSnapshot>>();
function snapshot(cwd: string) {
  let loading = pending.get(cwd);
  if (!loading) {
    loading = discoverSkills(cwd).finally(() => pending.delete(cwd));
    pending.set(cwd, loading);
  }
  return loading;
}

export async function getSkillCatalog(cwd: string) {
  return structuredClone((await snapshot(cwd)).catalog);
}

export async function getSkill(cwd: string, id: string): Promise<SkillDetail> {
  const entry = (await snapshot(cwd)).entries.get(id);
  if (!entry) throw new SkillError('NOT_FOUND');
  if (!entry.skill) throw new SkillError('SKILL_UNAVAILABLE');
  return { ...entry.info, body: skillBody(entry.skill) };
}

export async function prepareSkills(cwd: string, text: string) {
  const { active } = await snapshot(cwd);
  // Sense prepends one normalized quote. Never interpret commands inside quoted text or code.
  const command = /^(?:(> [^\r\n]+)\r?\n\r?\n)?\/skill:([^\s]*)(?:\s+([\s\S]*))?$/.exec(text);
  if (!command) return { active, input: text, explicit: false };
  const [, quote, name, args] = command;
  const skill = active.find(item => item.name === name);
  if (!skill || /["<>\r\n]/.test(name + skill.filePath)) throw new SkillError('SKILL_UNAVAILABLE');
  const body = skillBody(skill);
  if (!body) throw new SkillError('SKILL_UNAVAILABLE');
  // Pi 1.11's private expander silently sends the original command on failure and dispatches
  // extension commands first. Use its skill-block format with expansion disabled for this send.
  const block = `<skill name="${name}" location="${skill.filePath}">\nReferences are relative to ${skill.baseDir}.\n\n${body}\n</skill>`;
  return { active, input: [block, quote, args?.trim()].filter(Boolean).join('\n\n'), explicit: true };
}
