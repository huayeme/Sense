import type { AdvancedSettings, AdvancedChange, McpList, McpChange, McpCommand, ExtensionList, Skill, ResourceInfo, SkillList, PromptTemplate, SessionUsage, SearchMatch, Catalog, Preferences, SessionState, Prompt, ModelRef, Thinking, Part, Tool, AuthMethod, ProviderChange } from '../interface/index.ts';

export interface Attachment { token: string; name: string; type: string; size: number }
export type Message = { timestamp: number; attachments?: Attachment[] } & (Part | { role: 'user'; text: string });
export interface History {
  live?: { key: string; seq: number };
  usage: SessionUsage;
  messages: Message[];
  truncated?: string[];
  paging: { ids: string[]; before: string | null; after: string | null };
  model: ModelRef | null; thinking: Thinking;
}
export type Activity = { type: 'compaction'; active: boolean } | { type: 'delta'; text: string } | { type: 'thinking'; text: string } | ({ type: 'tool'; text: string } & Tool)
  | ({ type: 'result'; text: string } & Pick<Tool, 'id' | 'status'>);
export interface End extends History { type: 'end'; status: 'done' | 'stopped' | 'truncated' }
export interface Accepted { type: 'accepted'; id: string; cursor: string }
export interface Summary {
  id: string; key: string; status: 'running' | 'failed' | End['status']; updatedAt: number; title?: string; code?: string; compact?: boolean;
}
export type Notification =
  | { type: 'sync'; cursor: string; changes: Summary[]; active: Summary[]; seq: number; reset: boolean }
  | { type: 'change'; cursor: string; summary: Summary }
  | { type: 'progress'; key: string; seq: number; event: Activity };
export interface ChatList { cursor?: string; workspace: string; projectTrusted: boolean; name: string; chats: { id: string; title: string; updatedAt: number; busy?: boolean }[] }
export interface Routes {
  me: [undefined, SessionState];
  setup: [{password: string; code: string}, {ok: true}];
  login: [{password: string}, {ok: true}];
  logout: [Record<string, never>, {ok: true}];
  settings: [undefined | {profile?: {displayName: string}; appearance?: Partial<Preferences['appearance']>} | {enter: Partial<Preferences['enter']>},
    Pick<Preferences, 'appearance' | 'profile'> & {enter?: Partial<Preferences['enter']>; avatar?: string | null; defaultThinking?: Thinking}];
  advanced: [undefined | AdvancedChange, AdvancedSettings];
  'default-thinking': [{level: Thinking}, {level: Thinking}];
  avatar: [{avatar: string | null}, {avatar: string | null}];
  models: [undefined, Catalog];
  'provider-login': [{provider: string; method: AuthMethod}, void];
  'provider-answer': [{id: string; value: string}, {accepted: boolean}];
  'provider-logout': [{provider: string}, Catalog];
  'provider-catalog': [ProviderChange, Catalog];
  'default-model': [ModelRef, Catalog];
  mcp: [McpChange, McpList];
  [path: `mcp?${string}`]: [undefined, McpList];
  [path: `mcp/reload?${string}`]: [Record<string, never>, McpList];
  'mcp/command': [{ id: string; action: McpCommand; name: string }, void];
  extensions: [{path: string; enabled: boolean}, ResourceInfo[]];
  [path: `extensions?${string}`]: [undefined, ExtensionList];
  [path: `extensions/reload?${string}`]: [Record<string, never>, ExtensionList];
  skills: [{path: string; enabled: boolean}, ResourceInfo[]];
  [path: `skill?${string}`]: [undefined, Skill & {body: string}];
  [path: `skills?${string}`]: [undefined, SkillList];
  [path: `skills/reload?${string}`]: [Record<string, never>, SkillList];
  templates: [{name: string; markdown: string}, {ok: true}];
  [path: `templates?${string}`]: [undefined, PromptTemplate[]];
  [path: `templates/reload?${string}`]: [Record<string, never>, PromptTemplate[]];
  search: [{query: string}, SearchMatch[]];
  branch: [{id: string; turn: string; title: string; key: string; position: 'before' | 'at'}, Pick<History, 'messages' | 'paging' | 'truncated' | 'usage'> & {id: string}];
  rename: [{id: string; title: string}, {title: string}];
  chats: [undefined, ChatList];
  [path: `chat?${string}`]: [undefined, History & {busy: boolean; compaction: boolean}];
  [path: `prompt?${string}`]: [undefined | Prompt, Prompt];
  [path: `upload?${string}`]: [File, Attachment & {chat: string}];
  [path: `send?${string}`]: [undefined, { status: 'unknown' } | { id: string; status: 'running' | 'failed' | End['status'] }];
  [path: `events?${string}`]: [undefined, void];
  [path: `changes?${string}`]: [undefined, Extract<Notification, { type: 'sync' }>];
  send: [{key: string; id: string | null; text: string; model: ModelRef; initialPrompt?: Prompt; attachments: string[]; thinking?: Thinking; detached?: boolean}, End | Accepted];
  compact: [{id: string; focus?: string}, {status: 'done' | 'stopped'; usage: SessionUsage}];
  stop: [{id: string}, {id: string; busy: boolean}];
}
