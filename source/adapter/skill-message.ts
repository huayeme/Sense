import type { SessionEntry } from '@earendil-works/pi-coding-agent';
import type { Attachment } from './index.ts';
import { agentRuntime } from './runtime.ts';

const { sdk } = await agentRuntime();
const attachmentEntry = 'sense.attachments';
const skillEntry = 'sense.skill';

// Sense puts the quote first. Pi expects the command first, then a space and its arguments.
export function skillInput(text: string) {
  const match = /^(?:(> [^\r\n]+)\r?\n\r?\n)?(\/skill:[^\s]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) return;
  const [, quote, command, args] = match;
  const request = [quote, args?.trim()].filter(Boolean).join('\n\n');
  return request ? `${command} ${request}` : command;
}

// Keep a single adjacent entry: pagination and branching move it with the user message.
export type OriginalInput = { text: string; attachments?: Attachment[] };
export function inputEntry(input: OriginalInput) {
  return input.attachments?.length ? attachmentEntry : skillEntry;
}

export function originalInput(entry: SessionEntry | undefined): OriginalInput | undefined {
  if (entry?.type !== 'custom' || (entry.customType !== skillEntry && entry.customType !== attachmentEntry)) return;
  const data = entry.data as OriginalInput | undefined;
  if (typeof data?.text !== 'string') return;
  return data.attachments ? { text: data.text, attachments: data.attachments } : { text: data.text };
}

// Older Pi sessions saved the expanded command as the first message and as searchable text.
export function originalText(text: string) {
  if (!text.startsWith('<skill ')) return text;
  const block = sdk.parseSkillBlock(text);
  if (!block?.content.startsWith('References are relative to ')) return text;
  return [`/skill:${block.name}`, block.userMessage].filter(Boolean).join(' ');
}
