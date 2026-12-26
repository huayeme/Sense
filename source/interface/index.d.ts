type Group = 'chat' | 'image' | 'classifier';
interface ModelView {
  id: string; name: string; type: Group; input: string[]; output?: string[];
  context?: number; maxOutput?: number; thinking: string[]; manual: boolean;
  settings?: { displayName?: string; contextWindow?: number; maxTokens?: number; images: boolean; reasoning: boolean };
}
interface ProviderView {
  id: string; name: string; custom: boolean; oauth: boolean; key: boolean;
  models: ModelView[]; url?: string; protocol?: 'chat' | 'responses' | 'messages' | 'gemini';
  connection: 'oauth' | 'key' | 'local' | null; fields: string[];
}
interface ViewState {
  providers: ProviderView[]; visible: ProviderView[]; current: ProviderView | null;
  filter: string; group: Group; groups: { type: Group; count: number }[];
  models: ModelView[];
}
type Dialog = 'connect' | 'manageConnection' | 'key' | 'logout' | 'custom' | 'editProvider' | 'dropProvider' | 'addModel' | 'editModel' | 'dropModel';
type FormFields = Record<string, string | number | boolean | undefined>;
type Dispatch = (...event:
  | ['provider' | 'filter' | 'group', string]
  | ['reload' | 'overview' | 'manage' | 'language' | 'oauth' | 'cancel']
  | [Dialog, string?]
  | ['submit', { action: string; fields: FormFields | { models: FormFields[]; name?: string; protocol?: string; url?: string; key?: string } }]
) => Promise<void>;
export function createView(dispatch: Dispatch): {
  render(state: ViewState, part?: 'filter' | 'catalog'): void;
  dialog(action: Dialog, provider: ProviderView | null, value?: string): void;
  authorize(step: { url?: string; code?: string; manual?: boolean }): void;
  error(code: string): void;
  busy(active: boolean): void;
  close(): void;
  language(): void;
  loading(): void;
};
