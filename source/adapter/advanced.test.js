import assert from 'node:assert/strict';
import { mkdir, readFile, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { setupModel } from '../../tests/model.js';
import { agentRuntime } from './runtime.ts';

test('advanced settings preserve the Pi file, update live sessions at task boundaries and reset only owned fields', async t => {
  const pending = Promise.withResolvers();
  const { root, cwd, requests } = await setupModel(t, undefined, { usage: { prompt_tokens: 100000, completion_tokens: 2 },
    cost: { input: 10, output: 10, cacheRead: 0.1, cacheWrite: 10 }, control(request, emit, end) {
    if (!JSON.stringify(request.messages.at(-1)).includes('pause')) return false;
    pending.resolve(() => { emit({ role: 'assistant', content: 'done' }); emit({}, 'stop'); end(); });
    return true;
  } });
  const { sdk, agentDir } = await agentRuntime(root);
  const file = join(agentDir, 'settings.json');
  const modelFile = join(agentDir, 'models.json');
  const models = JSON.parse(await readFile(modelFile, 'utf8'));
  Object.assign(models.providers.fixture.models[1], { maxTokens: 64000, contextWindow: 256000, promptCache: { short: 300 }, compat: { supportsThinkingTokenBudget: true } });
  await writeFile(modelFile, JSON.stringify(models));
  const { readAdvanced, writeAdvanced, createChat } = await import('./index.ts');
  const change = (key, value) => writeAdvanced({ key, value });
  const original = { defaultProvider: 'fixture', defaultModel: 'local', retry: { provider: { maxRetries: 0, timeoutMs: 3456 }, maxAgentDelayMs: 9000 },
    unknown: { keep: 'private-marker' }, images: { autoResize: true } };
  await writeFile(file, JSON.stringify(original));
  const raw = async () => JSON.parse(await readFile(file, 'utf8'));
  const defaults = readAdvanced();
  assert.deepEqual(defaults, { budgets: {}, suggested: { minimal: 1024, low: 2048, medium: 8192, high: 16384 },
    transport: 'auto', cacheWarming: 'idle', retryEnabled: true, maxRetries: 3, baseDelayMs: 2000,
    httpIdleTimeoutMs: 300000, providerTimeoutMs: 3456 });
  for (const [key, value] of [['reset', false], ['high', 1], ['transport', 'invalid'], ['cacheWarming', true], ['retryEnabled', 1],
    ['maxRetries', -1], ['baseDelayMs', 1.5], ['httpIdleTimeoutMs', 2147483648], ['defaultModel', 'bad'], ['__proto__', {}]]) {
    assert.equal(change(key, value), null);
  }
  assert.equal(writeAdvanced({ key: 'reset', value: true, extra: true }), null);
  assert.deepEqual(await raw(), original);
  await mkdir(file + '.lock');
  try { assert.throws(() => change('cacheWarming', 'off')); } finally { await rmdir(file + '.lock'); }
  assert.deepEqual(await raw(), original);
  await writeFile(file, '{invalid');
  assert.throws(readAdvanced);
  assert.throws(() => change('reset', true));
  assert.equal(await readFile(file, 'utf8'), '{invalid');
  await writeFile(file, JSON.stringify({ ...original, thinkingBudgets: { high: 4444 }, websockets: false, httpIdleTimeoutMs: 'disabled' }));
  assert.equal(readAdvanced().httpIdleTimeoutMs, 0);
  assert.equal(readAdvanced().transport, 'sse');
  assert.deepEqual(change('maxRetries', 5).budgets, { high: 4444 });
  assert.deepEqual(change('low', 2222).budgets, { low: 2222, high: 4444 });
  assert.deepEqual(change('customBudgets', false).budgets, {});
  assert.deepEqual(change('customBudgets', true).budgets, defaults.suggested);
  assert.deepEqual(change('reset', true), defaults);
  assert.deepEqual(await raw(), original);

  const sessions = [];
  const bind = sdk.AgentSession.prototype.bindExtensions;
  t.mock.method(sdk.AgentSession.prototype, 'bindExtensions', function (...args) { sessions.push(this); return bind.apply(this, args); });
  const first = await createChat(cwd), second = await createChat(cwd);
  const high = (chat, text) => chat.send(text, undefined, { provider: 'fixture', id: 'alt/model' }, {}, [], 'high');
  const stream = t.mock.method(sessions[0].modelRuntime, 'streamSimple');
  assert.equal(await high(first, 'warm'), 'done');
  assert.equal(sessions[0].cacheWarmingStatus.state, 'scheduled');
  change('cacheWarming', 'streaming');
  assert.equal(sessions[0].cacheWarmingStatus.state, 'inactive');
  change('cacheWarming', 'idle');
  const running = high(first, 'pause');
  const finish = await Promise.race([pending.promise, running.then(() => assert.fail('request did not pause'))]);
  try {
    assert.equal(requests.at(-1).thinking_token_budget, 16384);
    change('customBudgets', true);
    change('high', 3333);
    change('transport', 'websocket-cached');
    change('httpIdleTimeoutMs', 12345);
    change('retryEnabled', false);
    change('cacheWarming', 'off');
    assert.equal(sessions[0].cacheWarmingStatus.state, 'inactive');
    for (const session of sessions) assert.equal(session.settingsManager.getCacheWarmingMode(), 'off');
    assert.equal(sessions[0].agent.transport, 'auto');
    assert.equal(sessions[0].settingsManager.getRetrySettings().enabled, true);
  } finally { finish(); }
  assert.equal(await running, 'done');
  for (const [index, chat] of [first, second].entries()) {
    assert.equal(await high(chat, 'next'), 'done');
    assert.equal(requests.at(-1).thinking_token_budget, 3333);
    const session = sessions[index];
    assert.equal(session.agent.transport, 'websocket-cached');
    assert.equal(session.settingsManager.getHttpIdleTimeoutMs(), 12345);
    assert.equal(session.settingsManager.getRetrySettings().enabled, false);
    assert.equal(session.settingsManager.getProviderRetrySettings().timeoutMs, 3456);
  }
  const options = stream.mock.calls.at(-1).arguments[2];
  assert.equal(options.timeoutMs, 3456);
  assert.equal(options.transport, 'websocket-cached');
  assert.equal(options.thinkingBudgets.high, 3333);
  const before = requests.length;
  await assert.rejects(high(first, 'simulate-unavailable'));
  assert.equal(requests.length - before, 1);
  change('maxRetries', 2);
  change('baseDelayMs', 5);
  change('retryEnabled', true);
  await assert.rejects(high(first, 'simulate-unavailable'));
  assert.equal(requests.length - before, 4);
  const fresh = sdk.SettingsManager.create(cwd, agentDir, { projectTrusted: false });
  assert.equal(fresh.getThinkingBudgets().high, 3333);
  assert.equal(fresh.getCacheWarmingMode(), 'off');
  assert.deepEqual(change('reset', true), defaults);
  assert.equal(await high(first, 'reset'), 'done');
  assert.equal(requests.at(-1).thinking_token_budget, 16384);
  assert.equal(sessions[0].agent.transport, 'auto');
  await Promise.all([first.close(), second.close()]);
  const after = await raw();
  for (const [key, value] of Object.entries(original)) assert.deepEqual(after[key], value);
  assert.ok(!('cacheWarming' in after || 'transport' in after || 'thinkingBudgets' in after));
});
