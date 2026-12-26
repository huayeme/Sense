export type AuthorizationPrompt =
  | { kind: 'method'; methods: ('browser' | 'deviceCode' | 'copyCode')[] }
  | { kind: 'enterpriseDomain'; defaultDomain: string }
  | { kind: 'manual' | 'copyCode' };

export interface AuthorizationStep { url?: string; code?: string; prompt?: AuthorizationPrompt }

export type Group = 'chat' | 'image' | 'classifier';
interface ModelView {
  id: string; name: string; type: Group; input: string[]; output?: string[];
  context?: number; maxOutput?: number; thinking: string[]; manual: boolean; enabled: boolean;
  settings?: { displayName?: string; contextWindow?: number; maxTokens?: number; images: boolean; reasoning: boolean };
}
interface ProviderView {
  id: string; name: string; custom: boolean; oauth: boolean; key: boolean;
  credentialType?: 'key' | 'token';
  notice?: 'googleTerms';
  canAddModel: boolean;
  models: ModelView[]; url?: string; protocol?: 'chat' | 'responses' | 'messages' | 'gemini';
  connection: 'oauth' | 'key' | 'local' | null; fields: string[];
}
export interface ViewState {
  providers: ProviderView[]; visible: ProviderView[]; current: ProviderView | null;
  filter: string; group: Group; groups: { type: Group; count: number }[];
  models: ModelView[];
}
type Dialog = 'connect' | 'manageConnection' | 'key' | 'logout' | 'custom' | 'editProvider' | 'dropProvider' | 'addModel' | 'editModel' | 'dropModel';
export type SubmitIntent =
  | 'createProvider' | 'updateProvider' | 'removeProvider'
  | 'addModels' | 'updateModel' | 'removeModel'
  | 'saveKey' | 'disconnect' | 'answerAuthorization';
export type Field = string | number | boolean | undefined;
export type FormFields = Record<string, Field | Record<string, Field>[]>;
export type ButtonAction = Dialog | 'provider' | 'group' | 'reload' | 'overview' | 'manage' | 'useModel' | 'language' | 'oauth' | 'cancel';
export type ViewEvent =
  | [Exclude<ButtonAction, 'provider' | 'group' | 'useModel'>, string?]
  | ['provider' | 'group' | 'filter' | 'useModel', string]
  | ['toggleModel', { modelId: string; enabled: boolean }]
  | ['pagehide' | 'workspace']
  | ['submit', { intent: SubmitIntent; fields: FormFields }];
export type Dispatch = (...event: ViewEvent) => Promise<void>;
export function createView(dispatch: Dispatch): {
  render(state: ViewState, part?: 'filter' | 'catalog' | 'enabled'): void;
  dialog(action: Dialog, provider: ProviderView | null, value?: string): void;
  authorize(step: AuthorizationStep): void;
  error(code: string): void;
  busy(active: boolean): void;
  saved(automatic?: boolean): void;
  useModel(provider: string, model: string): void;
  close(): void;
  language(): void;
  workspace(path: string): void;
  loading(): void;
};
