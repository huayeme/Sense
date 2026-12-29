import type { Catalog, ViewState, Provider, ProviderChange, ModelRef } from '../interface/index.ts';
import { cache } from './cache.ts';
import { requestJson } from './session.ts';

export function modelActions(catalog: ViewState['catalog']) {
  function apply(data: Catalog) {
    Object.assign(catalog, data, { status: 'ready', refreshFailed: false });
  }
  async function loadCatalog(force: boolean) {
    try {
      apply(await cache.read(['models'], () => requestJson('models', undefined, AbortSignal.timeout(15000)), { force }));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return false;
      if (catalog.status === 'ready') catalog.refreshFailed = true;
      else catalog.status = 'error';
    }
    return true;
  }
  async function logout(provider: string) {
    const data = await requestJson('provider-logout', { provider });
    apply(cache.put(['models'], data));
  }
  async function changeProvider(change: ProviderChange) {
    const data = await requestJson('provider-catalog', change, AbortSignal.timeout(15000));
    apply(cache.put(['models'], data));
  }
  async function saveDefault(model: ModelRef) {
    const data = await requestJson('default-model', model);
    apply(cache.put(['models'], data));
  }
  function enabledModels(provider: Provider) {
    return provider.models.filter(model => model.enabled);
  }
  function resolveModel(selection?: ModelRef | null) {
    if (catalog.status !== 'ready') return;
    const target = selection ?? catalog.defaultModel;
    if (!target) return;
    const provider = catalog.providers.find(entry => entry.id === target.provider && entry.connected);
    if (provider && enabledModels(provider).some(model => model.id === target.id)) {
      return { provider: provider.id, id: target.id };
    }
  }
  return { loadCatalog, logout, saveDefault, changeProvider, enabledModels, resolveModel };
}
