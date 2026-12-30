import type { BeforeAgentStartEvent, ContextEvent, ExtensionContext, InputEvent, AgentSessionEvent, SessionEntry, SessionManager as Manager, ModelRuntime as Runtime } from '@earendil-works/pi-coding-agent';
import type { Activity, Attachment, Catalog, Chat, ChatInstructions, ChatMessage, HistoryQuery, LoginInteraction, ModelRef, Thinking } from './index.ts';
import { historyPage } from './history-page.ts';
import { sessionSkills } from './skill-session.ts';
import { skillRuntime, SkillLoader } from './skill-runtime.ts';
import { sessionResources } from './skill-sources.ts';
import { inputEntry, originalInput, originalText, type OriginalInput } from './skill-message.ts';
import { i18n } from './i18n.ts';
import { constants } from 'node:fs';
import { open as openFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { describeManagedProvider, enabledModels, manualModel, modelDefaults, modelSelected,
  readProviderConfig, updateProviderConfig, writeProviderConfig } from './provider-config.ts';

type Upload = Attachment & { path: string };

const { sdk, agentDir } = await agentRuntime();
const { getSupportedThinkingLevels } = await import('@earendil-works/pi-ai/compat');
const { createAgentSession, SessionManager, ModelRuntime, SettingsManager } = sdk;
const modelsPath = join(agentDir, 'models.json');
let catalogRevision = 0;
let catalogWrite = Promise.resolve();
function writeCatalog<T>(action: (runtime: Runtime) => Promise<T>) {
  const update = catalogWrite.then(() => withRuntime(action));
  catalogWrite = update.then(() => {}, () => {});
  return update;
}

function settingsFor(cwd: string) {
  return SettingsManager.create(cwd, agentDir, { projectTrusted: false });
}

async function records(cwd: string) {
  return (await SessionManager.list(cwd)).filter(row => row.cwd === cwd);
}

export async function list(cwd: string) {
  return (await records(cwd)).map(row => ({
    id: row.id, title: row.name || originalText(row.firstMessage), updatedAt: row.modified.getTime(),
  }));
}

// Read saved history without starting an agent or loading workspace extensions.
export async function searchSources(cwd: string) {
  const rows = await records(cwd);
  return Promise.all(rows.map(async row => {
    const file = await stat(row.path, { bigint: true }).catch(() => null);
    if (!file) return null;
    return {
      id: row.id, title: row.name || originalText(row.firstMessage), updatedAt: row.modified.getTime(),
      revision: `${file.mtimeNs}:${file.size}`,
      read() {
        const manager = SessionManager.open(row.path);
        if (manager.getSessionId() !== row.id || manager.getCwd() !== cwd) throw new Error('NOT_FOUND');
        const branch = manager.getBranch();
        return historyPage(branch, { limit: branch.length }, entries => messages(entries, false))!;
      },
    };
  }));
}

export function create(cwd: string, id?: string) {
  return connect(cwd, SessionManager.create(cwd, undefined, { id }));
}

export async function open(cwd: string, id: string) {
  const row = (await records(cwd)).find(item => item.id === id);
  if (!row) return null;
  const manager = SessionManager.open(row.path);
  if (manager.getSessionId() !== id || manager.getCwd() !== cwd) return null;
  return connect(cwd, manager);
}

async function originalImage(file: Upload) {
  const handle = await openFile(file.path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size !== file.size || info.nlink !== 1) throw new Error(i18n.errors.sendFailed);
    return { type: 'image' as const, mimeType: file.type, data: await handle.readFile('base64') };
  } finally { await handle.close(); }
}

const thinkingEntry = 'sense.thinking';

function output(content: string | {type: string; text?: string}[]) {
  if (typeof content === 'string') return content;
  return (content ?? []).map(part => part.type === 'text' ? part.text : part.type === 'image' ? i18n.settings.image : '').join('\n');
}

function messages(branch: SessionEntry[], busy: boolean): ChatMessage[] {
  const tools = new Map<string, ChatMessage>();
  return branch.flatMap<ChatMessage>((entry, index) => {
    if (entry.type !== 'message') return [];
    const { role, timestamp } = entry.message;
    if (role === 'user') {
      tools.clear();
      const original = originalInput(branch[index - 1]);
      if (original) return [{ role, timestamp, ...original }];
      return [{ role, timestamp, text: originalText(output(entry.message.content)) }];
    }
    if (role === 'toolResult') {
      const { toolCallId, isError } = entry.message;
      const tool = tools.get(toolCallId);
      if (tool) Object.assign(tool, { text: output(entry.message.content), status: isError ? 'failed' : 'done' });
      tools.delete(toolCallId);
      return [];
    }
    if (role !== 'assistant') return [];
    return entry.message.content.flatMap<ChatMessage>(part => {
      if (part.type === 'text' && part.text) return [{ role, text: part.text, timestamp }];
      if (part.type === 'thinking' && !part.redacted && part.thinking) {
        return [{ role: 'thinking', text: part.thinking, timestamp }];
      }
      if (part.type !== 'toolCall') return [];
      const tool: ChatMessage = { role: 'tool', id: part.id, name: part.name, args: part.arguments,
        text: '', status: busy ? 'running' : 'stopped', timestamp };
      tools.set(part.id, tool);
      return [tool];
    });
  });
}

function activity(event: AgentSessionEvent): Activity | undefined {
  if (event.type === 'tool_execution_start') {
    return { type: 'tool', id: event.toolCallId, name: event.toolName, args: event.args, status: 'running', text: '' };
  }
  if (event.type === 'tool_execution_update' || event.type === 'tool_execution_end') {
    const status = event.type === 'tool_execution_update' ? 'running' : event.isError ? 'failed' : 'done';
    return { type: 'result', id: event.toolCallId, status, text: output((event.type === 'tool_execution_end' ? event.result : event.partialResult)?.content) };
  }
  if (event.type !== 'message_update') return;
  const part = event.assistantMessageEvent;
  if (part.type === 'thinking_delta') {
    const entry = part.partial.content[part.contentIndex];
    if (entry?.type !== 'thinking' || !entry.redacted) return { type: 'thinking', text: part.delta };
  }
}

export class InvalidThinkingLevel extends Error {}
export class ProviderAuthError extends Error {}
export class ModelUnavailable extends Error {}

async function connect(cwd: string, manager: Manager) {
  const resources = await sessionResources(cwd).catch(() => undefined);
  const settingsManager = settingsFor(cwd);
  let instructions: ChatInstructions | undefined;
  const skills = skillRuntime();
  function input(event: InputEvent) { return skills.input(event.text); }
  function context(event: ContextEvent, ctx: ExtensionContext) {
    if (ctx.model?.input.includes('image')) return;
    for (const message of event.messages) {
      if (message.role === 'user' && Array.isArray(message.content)) {
        message.content = message.content.filter(part => part.type !== 'image');
      }
    }
  }
  function beforeStart(event: BeforeAgentStartEvent) {
    if (!instructions) return;
    if (event.messageType === 'user') skills.beforeStart(event.prompt);
    const { systemPromptOptions } = event;
    systemPromptOptions.skills = resourceLoader.getSkills().skills;
    if (instructions.system) systemPromptOptions.customPrompt = instructions.system;
    const extra = [instructions.project, instructions.session].filter(Boolean);
    if (extra.length) systemPromptOptions.appendSystemPrompt = extra.join('\n\n');
  }
  const resourceLoader = new SkillLoader({
    cwd, agentDir, settingsManager: resources ?? sdk.SettingsManager.inMemory({}, { projectTrusted: false }),
    noSkills: true, noContextFiles: true, systemPrompt: '', appendSystemPrompt: [],
    extensionFactories: [pi => {
      pi.on('input', input);
      pi.on('context', context);
      pi.on('before_agent_start', beforeStart);
    }],
  });
  if (resources) await resourceLoader.reload();
  else {
    // Even noSkills triggers Pi's implicit filesystem scan. In isolation mode start
    // with an empty loader and install only Sense's own hooks, without discovery.
    const path = '<inline:sense>';
    const hooks: import('@earendil-works/pi-coding-agent').Extension = {
      path, resolvedPath: path, sourceInfo: sdk.createSyntheticSourceInfo(path, { source: 'inline' }),
      tools: new Map(), commands: new Map(), messageRenderers: new Map(), flags: new Map(), shortcuts: new Map(), handlers: new Map(),
    };
    hooks.handlers.set('input', [async event => input(event as InputEvent)]);
    hooks.handlers.set('context', [async (event, ctx) => context(event as ContextEvent, ctx as ExtensionContext)]);
    hooks.handlers.set('before_agent_start', [async event => beforeStart(event as BeforeAgentStartEvent)]);
    resourceLoader.getExtensions().extensions.push(hooks);
  }
  settingsManager.applyOverrides({ images: { autoResize: false } });
  let revision = catalogRevision;
  const { session } = await createAgentSession({ cwd, agentDir, sessionManager: manager, settingsManager, resourceLoader });
  const scope = await sessionSkills(cwd, session);
  const saved = manager.getBranch().findLast(entry => entry.type === 'custom' && entry.customType === thinkingEntry);
  let thinking: Thinking = saved?.type === 'custom' ? (saved.data as Thinking) ?? 'auto' : 'auto';
  let run: 'sending' | 'stopping' | null = null;
  const stopping = () => run === 'stopping';
  return {
    id: session.sessionId,
    skills: scope.catalog,
    async branch(turn: string, title: string) {
      // createBranchedSession changes its manager's identity. Never run it on the live manager.
      const path = manager.getSessionFile();
      if (!path) return null;
      const fork = SessionManager.open(path);
      if (fork.getSessionId() !== manager.getSessionId() || fork.getCwd() !== cwd) return null;
      const entries = fork.getBranch();
      const index = entries.findIndex(e => e.id === turn && e.type === 'message' && e.message.role === 'user');
      if (index < 0) return null;
      const end = originalInput(entries[index - 1]) ? index - 1 : index;
      const prefix = entries.slice(0, end);
      if (!prefix.some(entry => entry.type === 'message')) {
        const fresh = SessionManager.create(cwd);
        fresh.appendSessionInfo(title);
        return connect(cwd, fresh);
      }
      fork.createBranchedSession(prefix.at(-1)!.id);
      fork.appendSessionInfo(title);
      return connect(cwd, fork);
    },
    rename(title: string) { manager.appendSessionInfo(title); },
    get model() { return ref(session.model); },
    get busy() { return run !== null || !session.isIdle; },
    get thinking() { return thinking; },
    history(options?: HistoryQuery) {
      const branch = manager.getBranch();
      return options ? historyPage(branch, options, entries => messages(entries, this.busy)) : messages(branch, this.busy);
    },
    async send(text: string, onDelta: (text: string) => void, selection: ModelRef | null, prompts: ChatInstructions,
      files: Upload[], level: Thinking | undefined, onActivity: (event: Activity) => void, onAccepted?: () => void): ReturnType<Chat['send']> {
      instructions = prompts;
      run = 'sending';
      let reason: string | undefined, rejected: boolean | undefined, unsubscribe: (() => void) | undefined, earlyAbort: Promise<boolean> | undefined;
      try {
        const prepared = await skills.prepare(session, resourceLoader, scope, text);
        const refresh = revision !== catalogRevision;
        if (refresh) {
          const next = catalogRevision;
          await session.modelRuntime.refresh({ allowNetwork: false });
          revision = next;
        }
        const requested = selection ?? ref(session.model);
        if (requested) {
          const enabled = enabledModels(await readProviderConfig(modelsPath));
          if (!modelSelected(enabled, requested.provider, requested.id)) throw new ModelUnavailable();
          if (refresh || session.model?.provider !== requested.provider || session.model?.id !== requested.id) {
            const model = session.modelRuntime.getModel(requested.provider, requested.id);
            if (!model) throw new ModelUnavailable();
            if (model !== session.model) await session.setModel(model, { persist: false });
          }
        }
        const model = session.model;
        const available = session.getAvailableThinkingLevels();
        const selected = level ?? (thinking !== 'auto' && available.includes(thinking) ? thinking : 'auto');
        if (selected !== 'auto' && !available.includes(selected)) throw new InvalidThinkingLevel();
        const defaultLevel = model && settingsManager.getModelThinkingLevel(model.provider, model.id);
        session.setThinkingLevel(selected === 'auto' ? defaultLevel ?? settingsManager.getDefaultThinkingLevel() ?? 'medium' : selected);
        if (thinking !== selected) {
          manager.appendCustomEntry(thinkingEntry, selected);
          thinking = selected;
        }
        const images: Awaited<ReturnType<typeof originalImage>>[] = [];
        let receivedUser = false;
        let metadata: OriginalInput | undefined = prepared.explicit || originalText(text) !== text ? { text } : undefined;
        let input = prepared.input;
        if (files.length) {
          const attachments = files.map(({ token, name, type, size }) => ({ token, name, type, size }));
          metadata = { text, attachments };
          const paths = i18n.agent.attachments(files.map(file => JSON.stringify(file.path)).join('\n'));
          const separator = prepared.explicit && !input.includes(' ') ? ' ' : '\n\n';
          input = input ? input + separator + paths : paths;
          if (session.model?.input.includes('image') && !settingsManager.getBlockImages()) {
            for (const file of files) if (file.type) images.push(await originalImage(file));
          }
        }
        unsubscribe = session.subscribe(event => {
          if (event.type === 'message_end' && event.message.role === 'user') {
            if (prepared.explicit && !skills.acceptsMessage()) return;
            receivedUser = true;
            if (!metadata) return;
            if (!manager.getSessionName() && !manager.getBranch().some(entry => entry.type === 'message' && entry.message.role === 'user')) {
              manager.appendSessionInfo((text.trim() || files[0].name).slice(0, 64));
            }
            manager.appendCustomEntry(inputEntry(metadata), metadata);
            metadata = undefined;
          }
          if (event.type === 'message_end' && event.message.role === 'assistant') {
            reason = event.message.stopReason;
            rejected = reason === 'error' && /^(?:HTTP\s+)?401\b/i.test(event.message.errorMessage ?? '');
          }
          if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') {
            onDelta(event.assistantMessageEvent.delta);
          } else {
            const update = activity(event);
            if (update) onActivity(update);
          }
        });
        let admissionError: unknown;
        await session.prompt(input, {
          images: images.length ? images : undefined,
          expandPromptTemplates: prepared.explicit || !files.length,
          preflightResult(result) {
            skills.preflight(result);
            if (result !== 'started') return;
            // Pi calls this after expansion and auth. Throwing inside this callback
            // would leave its run active forever; abort and propagate after settling.
            try {
              if (prepared.explicit && !skills.acceptsMessage()) skills.assertDelivered(false, false);
              onAccepted?.();
            } catch (error) { admissionError = error; }
            if (admissionError || run === 'stopping') {
              earlyAbort = session.abort().then(() => true, () => false);
            }
          },
        });
        if (earlyAbort && !(await earlyAbort)) throw new Error(i18n.errors.abortFailed);
        if (admissionError) throw admissionError;
        if (rejected) throw new ProviderAuthError();
        if (reason === 'error') throw new Error(i18n.errors.generationFailed);
        if (stopping() || reason === 'aborted') return 'stopped';
        skills.assertDelivered(receivedUser, reason !== undefined);
        return reason === 'length' ? 'truncated' : 'done';
      } finally {
        instructions = undefined;
        skills.finish();
        resourceLoader.active = [];
        scope.end();
        run = null;
        unsubscribe?.();
      }
    },
    async stop() {
      if (run) run = 'stopping';
      if (!session.isIdle) await session.abort();
    },
    close() {
      scope.close();
      session.dispose();
      return session.modelRuntime.dispose();
    },
  };
}

function ref(model?: ModelRef) {
  return model ? { provider: model.provider, id: model.id } : null;
}

async function withRuntime<T>(action: (runtime: Runtime) => T | Promise<T>, builtin = false): Promise<T> {
  const runtime = await ModelRuntime.create({
    authPath: join(agentDir, 'auth.json'),
    modelsPath: builtin ? null : modelsPath,
    refreshOnCreate: !builtin,
  });
  try { return await action(runtime); }
  finally { await runtime.dispose(); }
}

export function availableModels() {
  return withRuntime(async runtime => {
    const enabled = enabledModels(await readProviderConfig(modelsPath));
    return runtime.getAvailableSnapshot()
      .filter(({ provider, id }) => modelSelected(enabled, provider, id))
      .map(({ provider, id }) => ({ provider, id }));
  });
}

export function catalog(cwd: string | null) {
  return withRuntime(async runtime => {
    const config = cwd ? await readProviderConfig(modelsPath) : { providers: {} };
    const enabled = enabledModels(config);
    const available = new Set(cwd ? runtime.getAvailableSnapshot().map(m => JSON.stringify([m.provider, m.id])) : []);
    const stored = new Map(cwd ? (await runtime.listCredentials()).map(c => [c.providerId, c.type]) : []);
    const providers = runtime.getProviders().map<Catalog['providers'][number]>(p => {
      const supports: ('oauth' | 'apikey')[] = [];
      if (p.auth?.oauth) supports.push('oauth');
      if (p.auth?.apiKey?.login) supports.push('apikey');
      const custom = describeManagedProvider(config, p.id);
      const runtimeModels = runtime.getModels(p.id);
      const models = runtimeModels.map(m => ({
        id: m.id, name: m.name || m.id, contextWindow: m.contextWindow, maxTokens: m.maxTokens,
        thinking: !!m.reasoning, levels: getSupportedThinkingLevels(m), image: m.input.includes('image'),
        selected: modelSelected(enabled, p.id, m.id),
        manual: manualModel(config, p.id, m.id),
        enabled: modelSelected(enabled, p.id, m.id) && available.has(JSON.stringify([p.id, m.id])),
        cost: { input: m.cost.input, output: m.cost.output, cacheRead: m.cost.cacheRead, cacheWrite: m.cost.cacheWrite },
      }));
      const connected = !!cwd && (runtime.hasConfiguredAuth(p.id) || models.some(m => available.has(JSON.stringify([p.id, m.id]))));
      const authMode = stored.get(p.id) === 'oauth' ? 'oauth' :
        stored.has(p.id) || supports.includes('apikey') ? 'apikey' : supports[0];
      const { local, ...details } = custom ?? {};
      const connection = connected ? local ? 'local' : authMode : undefined;
      return { ...details, id: p.id, name: p.name || p.id, supports, connected, authMode, connection,
        canAddModels: !!cwd && !!(custom || modelDefaults(config, p.id, runtimeModels)),
        removable: stored.has(p.id), models };
    });
    const settings = cwd ? settingsFor(cwd) : null;
    const provider = settings?.getDefaultProvider();
    const id = settings?.getDefaultModel();
    const defaultModel = provider && id && modelSelected(enabled, provider, id) ? ref(runtime.getModel(provider, id)) : null;
    return { providers, defaultModel, readOnly: !cwd };
  }, !cwd);
}

export function updateCatalog(cwd: string, input: Record<string, unknown>) {
  return writeCatalog(async runtime => {
    if (runtime.getError()) throw new Error('Pi provider configuration could not be loaded');
    const config = await readProviderConfig(modelsPath, true);
    const providers = runtime.getProviders().map(provider => ({
      id: provider.id, name: provider.name, models: runtime.getModels(provider.id),
    }));
    updateProviderConfig(config, input, providers);
    await writeProviderConfig(modelsPath, config);
    catalogRevision++;
    if (input.op === 'models' && typeof input.provider === 'string' && typeof input.previousId === 'string' &&
        Array.isArray(input.models) && typeof input.models[0]?.id === 'string') {
      const settings = settingsFor(cwd);
      const id = input.models[0].id.trim();
      if (id !== input.previousId && settings.getDefaultProvider() === input.provider && settings.getDefaultModel() === input.previousId) {
        settings.setDefaultModelAndProvider(input.provider, id);
        await settings.flush();
        if (settings.drainErrors().length) throw new Error(i18n.errors.settingsFailed);
      }
    }
  });
}

export function login(provider: string, method: 'oauth' | 'apikey', interaction: LoginInteraction, cwd?: string) {
  return withRuntime(async runtime => {
    if (describeManagedProvider(await readProviderConfig(modelsPath), provider)) return false;
    const type = method === 'oauth' ? 'oauth' : 'api_key';
    const auth = runtime.getProvider(provider)?.auth;
    if (!(method === 'oauth' ? auth?.oauth : auth?.apiKey)?.login) return false;
    const stored = (await runtime.listCredentials()).find(c => c.providerId === provider);
    if (stored && stored.type !== type) return false;
    const settings = cwd && type === 'oauth' ? settingsFor(cwd) : undefined;
    await runtime.login(provider, type, {
      signal: interaction.signal,
      async prompt(q) {
        const choices = ('options' in q ? q.options : undefined)?.map(({ id, label, description }) => ({ id, label, description }));
        const signal = AbortSignal.any([interaction.signal, q.signal].filter(s => s !== undefined));
        const answer = await interaction.ask({
          label: q.message, hint: 'placeholder' in q ? q.placeholder : undefined, choices, secret: q.type === 'secret' || q.type === 'manual_code',
        }, signal);
        signal.throwIfAborted();
        if (typeof answer !== 'string' || (choices && !choices.some(c => c.id === answer)) ||
            (q.type === 'secret' && !answer.trim()) ||
            (type === 'api_key' && (/^[!$]/.test(answer.trim()) || /[\r\n]/.test(answer)))) {
          throw new Error(i18n.errors.invalidLogin);
        }
        return answer.trim();
      },
      notify(event) {
        if (event.type === 'device_code') {
          const complete = 'verificationUriComplete' in event && event.verificationUriComplete;
          const url = typeof complete === 'string' && complete || event.verificationUri;
          interaction.show({ url, code: event.userCode });
        } else if (event.type === 'auth_url') {
          interaction.show({ url: event.url, text: event.instructions });
        } else {
          interaction.show({ text: event.message });
          for (const link of event.type === 'info' ? event.links ?? [] : []) interaction.show({ url: link.url, text: link.label });
        }
      },
    }, settings ? { agentName: 'Sense', getDeviceId: () => settings.getOrCreateDeviceId() } : undefined)
      .finally(() => settings?.flush());
    catalogRevision++;
    return true;
  });
}

export function logout(provider: string, keyOnly = false) {
  return writeCatalog(async runtime => {
    const entry = (await runtime.listCredentials()).find(c => c.providerId === provider);
    if (!entry || (keyOnly && entry.type !== 'api_key')) return false;
    await runtime.logout(provider);
    catalogRevision++;
    return true;
  });
}

export function setDefault(cwd: string, model: ModelRef) {
  return writeCatalog(async runtime => {
    if (!modelSelected(enabledModels(await readProviderConfig(modelsPath)), model.provider, model.id)) return false;
    if (!runtime.getAvailableSnapshot().some(m => m.provider === model.provider && m.id === model.id)) return false;
    const settings = settingsFor(cwd);
    settings.setDefaultModelAndProvider(model.provider, model.id);
    await settings.flush();
    if (settings.drainErrors().length) throw new Error(i18n.errors.settingsFailed);
    return true;
  });
}
