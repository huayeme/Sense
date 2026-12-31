import type { McpList, McpChange, McpCommand, ExtensionList, Skill, ResourceInfo, SkillList, PromptTemplate, SessionUsage, SearchMatch, Catalog, Preferences, SessionState, Prompt, ModelRef, Thinking, Part, Tool, AuthMethod, ProviderChange } from '../interface/index.ts';

export interface Attachment { token: string; name: string; type: string; size: number }
export type Message = { timestamp: number; attachments?: Attachment[] } & (Part | { role: 'user'; text: string });
export interface History {
  usage: SessionUsage;
  messages: Message[];
  paging: { ids: string[]; before: string | null; after: string | null };
  model: ModelRef | null; thinking: Thinking;
}
export type Activity = { type: 'compaction'; active: boolean } | { type: 'delta'; text: string } | { type: 'thinking'; text: string } | ({ type: 'tool'; text: string } & Tool)
  | ({ type: 'result'; text: string } & Pick<Tool, 'id' | 'status'>);
export interface End extends History { type: 'end'; status: 'done' | 'stopped' | 'truncated' }
export interface ChatList { workspace: string; name: string; chats: { id: string; title: string; updatedAt: number; busy?: boolean }[] }
export interface Routes {
  me: [undefined, SessionState];
  setup: [{password: string; code: string}, {ok: true}];
  login: [{password: string}, {ok: true}];
  logout: [Record<string, never>, {ok: true}];
  settings: [undefined | {profile?: {displayName: string}; appearance?: Partial<Preferences['appearance']>}, Pick<Preferences, 'appearance' | 'profile'> & {avatar?: string | null; defaultThinking?: Thinking}];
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
  branch: [{id: string; turn: string; title: string; key: string; position: 'before' | 'at'}, Pick<History, 'messages' | 'paging' | 'usage'> & {id: string}];
  rename: [{id: string; title: string}, {title: string}];
  chats: [undefined, ChatList];
  [path: `chat?${string}`]: [undefined, History & {busy: boolean; compaction: boolean}];
  [path: `prompt?${string}`]: [undefined | Prompt, Prompt];
  [path: `upload?${string}`]: [File, Attachment & {chat: string}];
  [path: `send?${string}`]: [undefined, { status: 'unknown' } | { id: string; status: 'running' | 'failed' | End['status'] }];
  send: [{key: string; id: string | null; text: string; model: ModelRef; initialPrompt?: Prompt; attachments: string[]; thinking?: Thinking}, End];
  compact: [{id: string; focus?: string}, {status: 'done' | 'stopped'; usage: SessionUsage}];
  stop: [{id: string}, {id: string; busy: boolean}];
}
