import type { SessionManager as Manager } from '@earendil-works/pi-coding-agent';
import { closeSync, linkSync, mkdirSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { agentRuntime } from './runtime.ts';
import { originalInput } from './skill-message.ts';

const { sdk: { SessionManager } } = await agentRuntime();

// Pi writes a persistent fork immediately if its prefix contains a conversation.
// Build the exact same path (including labels) in memory. Only admission may
// publish it; abandoning a preview never involves deleting existing history.
export function previewBranch(source: Manager, turn: string, title: string) {
  const entries = source.getBranch();
  const at = entries.findIndex(e => e.id === turn && e.type === 'message' && e.message.role === 'user');
  if (at < 0) return null;
  const cwd = source.getCwd();
  const end = originalInput(entries[at - 1]) ? at - 1 : at;
  const prefix = entries.slice(0, end);
  const memory = SessionManager.inMemory(cwd, undefined, structuredClone(prefix));
  if (prefix.some(e => e.type === 'message' && e.message.role !== 'system')) {
    memory.createBranchedSession(prefix.at(-1)!.id);
  } else memory.newSession();
  memory.appendSessionInfo(title);
  const disk = SessionManager.create(cwd, undefined, { id: memory.getSessionId(), parentSession: source.getSessionFile() });
  const path = disk.getSessionFile()!;
  let current = memory;
  // AgentSession and its extensions retain the manager passed at construction.
  // Forward their calls to the persistent manager only after the transaction.
  const manager = new Proxy(disk, {
    get(_target, key) {
      const value = Reflect.get(current, key);
      return typeof value === 'function' ? value.bind(current) : value;
    },
  });
  function admit(accept?: (publish: () => void) => void) {
    if (current === disk) { accept?.(() => {}); return; }
    let published = false, active = true;
    function publish() {
      if (!active || published) return;
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const temp = `${path}.${randomUUID()}.tmp`;
      const fd = openSync(temp, 'wx', 0o600);
      try {
        try {
          for (const entry of [disk.getHeader(), ...current.getEntries()]) writeFileSync(fd, JSON.stringify(entry) + '\n');
        } finally { closeSync(fd); }
        // Never overwrite a session, even if another writer won the race.
        linkSync(temp, path);
        published = true;
      } finally { unlinkSync(temp); }
      disk.setSessionFile(path);
    }
    try {
      accept?.(publish);
      if (!published) publish();
      current = disk;
    } catch (error) {
      if (published) unlinkSync(path);
      throw error;
    } finally { active = false; }
  }
  return { manager, admit };
}
