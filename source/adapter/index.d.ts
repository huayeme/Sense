export type AuthorizationPrompt =
  | { kind: 'method'; methods: ('browser' | 'deviceCode' | 'copyCode')[] }
  | { kind: 'enterpriseDomain'; defaultDomain: string }
  | { kind: 'manual' | 'copyCode' };

export interface ProviderFields {
  name: string; url: string; protocol: 'chat' | 'responses' | 'messages' | 'gemini';
}

export interface Model {
  id: string;
  name: string;
  type: 'chat' | 'image' | 'classifier';
  input: ('text' | 'image')[];
  output?: ('text' | 'image')[];
  context?: number;
  maxOutput?: number;
  manual: boolean;
  settings?: { displayName?: string; contextWindow?: number; maxTokens?: number; images: boolean; reasoning: boolean };
  thinking: ('off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max')[];
}

export interface Provider {
  id: string;
  name: string;
  custom: boolean;
  credentialType?: 'key' | 'token';
  notice?: 'googleTerms';
  canAddModel: boolean;
  url?: string;
  protocol?: ProviderFields['protocol'];
  models: Model[];
  oauth: boolean;
  key: boolean;
  connection: 'oauth' | 'key' | 'local' | null;
  fields: ('resource' | 'account' | 'gateway')[];
}

export interface ModelInput {
  id: string;
  name?: string;
  input: ('text' | 'image')[];
  reasoning: boolean;
  contextWindow?: number;
  maxTokens?: number;
}

export interface Providers {
  catalog(): Promise<Provider[]>;
  setKey(id: string, values: { key: string; account?: string; gateway?: string; resource?: string }): Promise<void>;
  oauth(id: string, interaction: {
    signal: AbortSignal;
    notify(event: { url: string; code?: string }): void;
    prompt(question: AuthorizationPrompt, signal: AbortSignal): Promise<string>;
  }): Promise<void>;
  logout(id: string): Promise<void>;
  addProvider(input: ProviderFields & { key?: string; models: ModelInput[] }): Promise<string>;
  editProvider(id: string, input: ProviderFields): Promise<void>;
  removeProvider(id: string): Promise<void>;
  addModels(id: string, models: ModelInput[]): Promise<void>;
  editModel(id: string, originalId: string, model: ModelInput): Promise<void>;
  removeModel(id: string, modelId: string): Promise<void>;
  close(): Promise<void>;
}

export class ProviderError extends Error {}
export function openProviders(dir?: string, options?: { network?: boolean }): Promise<Providers>;
