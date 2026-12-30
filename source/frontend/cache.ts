type Scope = (string | undefined)[];
interface Entry<T = unknown> {
  scope: Scope; expires: number; value?: T; write?: boolean; pending?: Promise<T> | null;
}

export class SupersededRead extends DOMException {
  constructor() { super('Superseded', 'AbortError'); }
}

export function createCache(maxEntries = 64) {
  const entries = new Map<string, Entry>();
  function lookup(scope: Scope) {
    return entries.get(JSON.stringify(scope));
  }
  function store(scope: Scope, entry: Entry) {
    const key = JSON.stringify(scope);
    entries.delete(key);
    entries.set(key, entry);
    for (const [id, candidate] of entries) {
      if (entries.size <= maxEntries) break;
      if (!candidate.pending && candidate !== entry) entries.delete(id);
    }
  }
  function put<T>(scope: Scope, value: T, ttl = 30000) {
    store(scope, { scope, value, expires: Date.now() + ttl });
    return value;
  }
  function invalidate(...prefix: Scope) {
    for (const [key, entry] of entries) {
      if (prefix.every((part, i) => entry.scope[i] === part)) entries.delete(key);
    }
  }
  function fresh(scope: Scope) {
    return (lookup(scope)?.expires ?? 0) > Date.now();
  }
  function read<T>(scope: Scope, load: () => T | Promise<T>, { ttl = 30000, force = false, write = false } = {}) {
    const previous = lookup(scope) as Entry<T> | undefined;
    if (!write && previous?.pending) return previous.pending;
    if (!write && !force && previous && fresh(scope)) return Promise.resolve(previous.value!);
    const entry: Entry<T> = { scope, value: previous?.value, expires: 0, write };
    entry.pending = Promise.resolve().then(load).then(value => {
      if (lookup(scope) !== entry) throw new SupersededRead();
      return put(scope, value, ttl);
    }, error => {
      if (!write && lookup(scope) !== entry) throw new SupersededRead();
      throw error;
    }).finally(() => {
      if (lookup(scope) === entry) {
        entry.pending = null;
        entry.write = false;
      }
    });
    store(scope, entry);
    return entry.pending;
  }
  return { put, invalidate, read, fresh, peek: (scope: Scope) => lookup(scope)?.value,
    pending: (scope: Scope) => !!lookup(scope)?.pending, saving: (scope: Scope) => !!lookup(scope)?.write };
}

export const cache = createCache();
