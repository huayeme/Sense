type Group = 'chat' | 'image' | 'classifier';
interface ModelView {
  id: string; name: string; type: Group; input: string[]; output?: string[];
  context?: number; maxOutput?: number; thinking: string[]; manual: boolean;
}
interface ProviderView {
  id: string; name: string; custom: boolean; oauth: boolean; key: boolean;
  connection: 'oauth' | 'key' | 'local' | null; fields: string[];
}
interface ViewState {
  providers: ProviderView[]; visible: ProviderView[]; current: ProviderView | null;
  filter: string; query: string; group: Group; groups: { type: Group; count: number }[];
  models: ModelView[];
}
type Dialog = 'connect' | 'manageConnection' | 'key' | 'logout' | 'custom' | 'dropProvider' | 'addModel' | 'dropModel';
type Dispatch = (...event:
  | ['provider' | 'query' | 'filter' | 'group', string]
  | ['reload' | 'overview' | 'manage' | 'language' | 'oauth' | 'cancel']
  | [Dialog, string?]
  | ['submit', { action: string; fields: Record<string, string | number | boolean | undefined> }]
) => Promise<void>;
export function createView(dispatch: Dispatch): {
  render(state: ViewState, part?: 'providers' | 'models' | 'catalog'): void;
  dialog(action: Dialog, provider: ProviderView | null, value?: string): void;
  authorize(step: { url?: string; code?: string; manual?: boolean }): void;
  error(code: string): void;
  busy(active: boolean): void;
  close(): void;
  language(): void;
  loading(): void;
};
