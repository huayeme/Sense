import assert from 'node:assert/strict';
import test from 'node:test';
import { describeModel, InvalidProviderConfig, updateProviderConfig } from './provider-config.ts';

test('custom connection actions cannot replace a credential or alter other provider fields', () => {
  const config = { providers: {} };
  updateProviderConfig(config, { op: 'save', name: 'test', protocol: 'openai-completions', baseUrl: 'http://localhost:1234',
    key: 'fixture', headers: [{ key: 'X-Test', value: 'sample' }],
    models: [{ id: 'one', contextWindow: 8192, maxTokens: 1024, thinking: false, image: true }] }, []);
  const [provider] = Object.keys(config.providers);
  const entry = config.providers[provider];
  const original = structuredClone(entry);
  const change = action => updateProviderConfig(config, { op: 'connection', provider, action }, []);
  assert.throws(() => change('enableLocal'), InvalidProviderConfig);
  assert.throws(() => change('disableLocal'), InvalidProviderConfig);
  change('removeKey');
  assert.ok(!('apiKey' in entry));
  change('enableLocal');
  assert.equal(entry.senseLocal, true);
  assert.throws(() => change('removeKey'), InvalidProviderConfig);
  change('disableLocal');
  delete original.apiKey;
  assert.deepEqual(entry, original);
  assert.throws(() => updateProviderConfig(config, { op: 'connection', provider: 'builtin', action: 'enableLocal' }, []), InvalidProviderConfig);
});

test('catalog preserves explicit zero, partial and cleared prices across model edits', () => {
  const provider = 'sample';
  const catalog = [{ id: provider, name: 'Sample', models: [
    { id: 'builtin', api: 'openai-completions', baseUrl: 'https://example.org/' },
  ] }];
  const model = { id: 'added', contextWindow: 8192, maxTokens: 1024, thinking: false, image: true };
  const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let config = { providers: {} };
  function save(cost) {
    updateProviderConfig(config, { op: 'models', provider, previousId: model.id, models: [{ ...model, cost }] }, catalog);
    config = JSON.parse(JSON.stringify(config));
    const stored = config.providers[provider].models[0];
    if (stored.cost) assert.deepEqual(stored.cost, { ...zero, ...cost });
    return describeModel(config, provider, model.id, stored.cost ?? zero).cost;
  }
  assert.deepEqual(describeModel(config, provider, 'builtin', zero), { manual: false, cost: zero });
  updateProviderConfig(config, { op: 'models', provider, models: [model] }, catalog);
  assert.equal(describeModel(config, provider, model.id, zero).cost, undefined);
  assert.deepEqual(save({ input: 0, cacheWrite: 0.25 }), { input: 0, cacheWrite: 0.25 });
  assert.deepEqual(save(zero), zero);
  assert.equal(save({}), undefined);
  assert.throws(() => save({ output: -1 }), InvalidProviderConfig);
});
