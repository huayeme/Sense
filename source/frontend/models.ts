import type { Catalog, ViewState, Provider, ProviderChange, ModelRef } from '../interface/index.ts';
import { cache } from './cache.ts';
import { nextReadDelay, requestJson } from './session.ts';

export function modelActions(catalog: ViewState['catalog'], retry: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, delay: number | undefined;
  function apply(data: Catalog) {
    clearTimeout(timer);
    delay = undefined;
    Object.assign(catalog, data, { status: 'ready', refreshFailed: false });
  }
  async function loadCatalog(force: boolean, background = false) {
    try {
      apply(await cache.read(['models'], () => requestJson('models', undefined, AbortSignal.timeout(15000)), { force }));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return false;
      if (catalog.status !== 'ready') catalog.status = 'error';
      else {
        clearTimeout(timer);
        delay = nextReadDelay(delay);
        timer = setTimeout(retry, delay);
        // Only a foreground request (e.g. verifying a provider login) needs a visible result.
        if (background) return false;
        catalog.refreshFailed = true;
      }
    }
    return true;
  }
  // Every mutation returns a full snapshot. Serialize the request, not just its response.
  let writes = Promise.resolve();
  type DefaultWrite = { model: ModelRef; task: Promise<void> };
  let queuedDefault: DefaultWrite | undefined;
  function write(send: () => Promise<Catalog>) {
    queuedDefault = undefined;
    const task = writes.then(async () => {
      apply(cache.put(['models'], await send()));
    });
    writes = task.catch(() => {});
    return task;
  }
  function logout(provider: string) {
    return write(() => requestJson('provider-logout', { provider }, AbortSignal.timeout(15000)));
  }
  function changeProvider(change: ProviderChange) {
    return write(() => requestJson('provider-catalog', change, AbortSignal.timeout(15000)));
  }
  function saveDefault(model: ModelRef) {
    // Coalesce only adjacent choices that have not yet reached the server.
    if (queuedDefault) {
      queuedDefault.model = model;
      return queuedDefault.task;
    }
    const choice: DefaultWrite = { model, task: write(() => {
      if (queuedDefault === choice) queuedDefault = undefined;
      return requestJson('default-model', choice.model, AbortSignal.timeout(15000));
    }) };
    queuedDefault = choice;
    return choice.task;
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
