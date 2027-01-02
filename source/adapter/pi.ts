import type { AgentSessionEvent, SessionEntry, SessionManager as Manager, ModelRuntime as Runtime } from '@earendil-works/pi-coding-agent';
import type { Activity, Attachment, Catalog, Chat, ChatInstructions, ChatMessage, HistoryQuery, LoginInteraction, ModelRef, Thinking } from './index.ts';
import * as mcp from './mcp.ts';
import { loadedExtensions, loadedSkills } from './resource-config.ts';
import { historyPage } from './history-page.ts';
import { i18n } from './i18n.ts';
import { constants } from 'node:fs';
import { open as openFile, stat, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { agentRuntime } from './runtime.ts';
import { runtimeSettings } from './advanced.ts';
import { describeManagedProvider, describeModel, enabledModels, modelDefaults, modelSelected,
  readProviderConfig, updateProviderConfig, writeProviderConfig } from './provider-config.ts';

type Upload = Attachment & { path: string };
type Metadata = { text: string; attachments: Attachment[] };

const { sdk, agentDir } = await agentRuntime();
const { clampThinkingLevel, getSupportedThinkingLevels } = await import('@earendil-works/pi-ai/compat');
const { createAgentSession, DefaultResourceLoader, SessionManager, ModelRuntime, SettingsManager } = sdk;
const modelsPath = join(agentDir, 'models.json');
let catalogRevision = 0;
let catalogWrite = Promise.resolve();
function writeCatalog<T>(action: (runtime: Runtime) => Promise<T>) {
  const update = catalogWrite.then(() => withRuntime(action));
  catalogWrite = update.then(() => {}, () => {});
  return update;
}

export const projectTrusted = false;
export function settingsFor(cwd: string) {
  return SettingsManager.create(cwd, agentDir, { projectTrusted });
}

// The catalog previews the same automatic choice as a send. Never persist it as a user selection.
function automaticThinking(model: Parameters<typeof clampThinkingLevel>[0], settings: ReturnType<typeof settingsFor> | null) {
  const requested = settings?.getModelThinkingLevel(model.provider, model.id) ?? settings?.getDefaultThinkingLevel() ?? 'medium';
  return clampThinkingLevel(model, requested);
}

function templateInfo({ name, description, argumentHint }: { name: string; description: string; argumentHint?: string }) {
  return { name, description, argumentHint };
}

// No agent session exists yet in the welcome composer. Use Pi's resource resolution
// with the same trust policy, without starting an agent or running extensions.
async function previewResources(cwd: string, kind: 'templates' | 'skills') {
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager: settingsFor(cwd),
    noContextFiles: true, noSkills: kind !== 'skills', noPromptTemplates: kind !== 'templates', noThemes: true, noExtensions: true });
  await loader.reload();
  return loader;
}

export async function previewSkills(cwd: string) {
  return loadedSkills((await previewResources(cwd, 'skills')).getSkills());
}

export async function templates(cwd: string) {
  return (await previewResources(cwd, 'templates')).getPrompts().prompts.map(templateInfo);
}

export async function createTemplate(name: string, markdown: string) {
  const dir = join(agentDir, 'prompts');
  if (await realpath(dir) !== dir) throw new Error(i18n.agent.invalidPath(dir));
  await writeFile(join(dir, `${name}.md`), markdown, { flag: 'wx', mode: 0o600 });
}

async function records(cwd: string) {
  return (await SessionManager.list(cwd)).filter(row => row.cwd === cwd);
}

export async function list(cwd: string) {
  return (await records(cwd)).map(row => ({
    id: row.id, title: row.name || row.firstMessage, updatedAt: row.modified.getTime(),
  }));
}

// Read saved history without starting an agent or loading workspace extensions.
export async function searchSources(cwd: string) {
  const rows = await records(cwd);
  return Promise.all(rows.map(async row => {
    const file = await stat(row.path, { bigint: true }).catch(() => null);
    if (!file) return null;
    return {
      id: row.id, title: row.name || row.firstMessage, updatedAt: row.modified.getTime(),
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

const attachmentEntry = 'sense.attachments';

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
      const previous = branch[index - 1];
      if (previous?.type === 'custom' && previous.customType === attachmentEntry) {
        const { text, attachments } = previous.data as Metadata;
        return [{ role, timestamp, text, attachments }];
      }
      return [{ role, timestamp, text: output(entry.message.content) }];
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
  if (event.type === 'compaction_start' || event.type === 'compaction_end') {
    return { type: 'compaction', active: event.type === 'compaction_start' };
  }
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

async function connect(cwd: string, manager: Manager, previousSessionFile?: string) {
  const settingsManager = settingsFor(cwd);
  const bindSettings = runtimeSettings(settingsManager);
  let instructions: ChatInstructions | undefined;
  let attachmentPaths: string | undefined;
  let mcpLogin: LoginInteraction | undefined;
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir, settingsManager,
    noContextFiles: true,
    systemPrompt: '',
    appendSystemPrompt: [],
    extensionFactories: [
      ...mcp.mcpExtensions(url => mcpLogin?.show({ url })),
      { name: 'sense', hidden: true, factory: pi => {
        pi.on('message_end', ({ message }) => {
          if (message.role !== 'user' || !attachmentPaths) return;
          const content = typeof message.content === 'string'
            ? `${message.content}\n\n${attachmentPaths}`
            : message.content.concat({ type: 'text', text: attachmentPaths });
          attachmentPaths = undefined;
          return { message: { ...message, content } };
        });
        pi.on('context', (event, ctx) => {
          if (ctx.model?.input.includes('image')) return;
          for (const message of event.messages) {
            if (message.role === 'user' && Array.isArray(message.content)) {
              message.content = message.content.filter(part => part.type !== 'image');
            }
          }
        });
        pi.on('before_agent_start', ({ systemPromptOptions }) => {
          if (!instructions) return;
          if (instructions.system) systemPromptOptions.customPrompt = instructions.system;
          const extra = [instructions.project, instructions.session].filter(Boolean);
          if (extra.length) systemPromptOptions.appendSystemPrompt = extra.join('\n\n');
        });
      } },
    ],
  });
  await resourceLoader.reload();
  settingsManager.applyOverrides({ images: { autoResize: false } });
  let revision = catalogRevision;
  const { session } = await createAgentSession({
    cwd, agentDir, sessionManager: manager, settingsManager, resourceLoader,
    sessionStartEvent: previousSessionFile ? { type: 'session_start', reason: 'fork', previousSessionFile } : undefined,
  });
  await session.bindExtensions({});
  const advanced = bindSettings(session);
  const saved = manager.getBranch().findLast(entry => entry.type === 'custom' && entry.customType === thinkingEntry);
  let thinking: Thinking = saved?.type === 'custom' ? (saved.data as Thinking) ?? 'auto' : 'auto';
  let run: 'sending' | 'stopping' | 'compacting' | 'mcp' | 'reloading' | null = null;
  const stopping = () => run === 'stopping';
  return {
    id: session.sessionId,
    mcp: () => mcp.connections(session),
    async mcpCommand(action: mcp.McpAction, name: string, interaction: LoginInteraction) {
      run = 'mcp';
      mcpLogin = interaction;
      try { return await mcp.execute(session, action, name, interaction); }
      finally { mcpLogin = undefined; run = null; }
    },
    extensions: () => loadedExtensions(resourceLoader.getExtensions()),
    skills: () => loadedSkills(resourceLoader.getSkills()),
    templates: () => session.promptTemplates.map(templateInfo),
    async reload() {
      run = 'reloading';
      try {
        await session.reload();
      } finally {
        settingsManager.applyOverrides({ images: { autoResize: false } });
        run = null;
      }
    },
    async branch(turn: string, title: string, position: 'before' | 'at' = 'before') {
      const path = manager.getSessionFile();
      if (!path) return null;
      // Pi switches the manager to the fork. Keep the live source session intact.
      const fork = SessionManager.open(path);
      if (fork.getSessionId() !== manager.getSessionId() || fork.getCwd() !== cwd) return null;
      const pathEntries = fork.getBranch();
      const index = pathEntries.findIndex(item => item.id === turn);
      const entry = pathEntries[index];
      if (entry?.type !== 'message' || entry.message.role !== 'user') return null;
      let leaf: string | null;
      if (position === 'at') {
        // A displayed reply can span several Pi messages separated by tool calls.
        leaf = null;
        for (let i = index + 1; i < pathEntries.length; i++) {
          const next = pathEntries[i];
          if (next.type !== 'message') continue;
          if (next.message.role === 'user') break;
          if (next.message.role === 'assistant' && next.message.content.some(part => part.type === 'text' && part.text)) {
            leaf = next.id;
          }
        }
        if (!leaf) return null;
      } else {
        const parent = entry.parentId ? fork.getEntry(entry.parentId) : undefined;
        leaf = parent?.type === 'custom' && parent.customType === attachmentEntry ? parent.parentId : entry.parentId;
      }
      if (leaf) fork.createBranchedSession(leaf);
      else fork.newSession({ parentSession: path });
      fork.appendSessionInfo(title);
      return connect(cwd, fork, path);
    },
    rename(title: string) { manager.appendSessionInfo(title); },
    get usage() {
      const { tokens, cost, contextUsage } = session.getSessionStats();
      return { tokens, cost, contextUsage };
    },
    get model() { return ref(session.model); },
    get compaction() { return run === 'compacting' || session.isCompacting; },
    get busy() { return run !== null || !session.isIdle; },
    get thinking() { return thinking; },
    history(options?: HistoryQuery) {
      const branch = manager.getBranch();
      return options ? historyPage(branch, options, entries => messages(entries, this.busy)) : messages(branch, this.busy);
    },
    async send(text: string, onDelta: (text: string) => void, selection: ModelRef | null, prompts: ChatInstructions,
      files: Upload[], level: Thinking | undefined, onActivity: (event: Activity) => void): ReturnType<Chat['send']> {
      instructions = prompts;
      run = 'sending';
      let reason: string | undefined, rejected: boolean | undefined, unsubscribe: (() => void) | undefined, earlyAbort: Promise<boolean> | undefined;
      try {
        await advanced.sync();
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
        if (!model) throw new ModelUnavailable();
        const available = session.getAvailableThinkingLevels();
        const selected = level ?? (thinking !== 'auto' && available.includes(thinking) ? thinking : 'auto');
        if (selected !== 'auto' && !available.includes(selected)) throw new InvalidThinkingLevel();
        session.setThinkingLevel(selected === 'auto' ? automaticThinking(model, settingsManager) : selected);
        if (thinking !== selected) {
          manager.appendCustomEntry(thinkingEntry, selected);
          thinking = selected;
        }
        const images: Awaited<ReturnType<typeof originalImage>>[] = [];
        let metadata: Metadata | undefined;
        let input = text;
        if (files.length) {
          const attachments = files.map(({ token, name, type, size }) => ({ token, name, type, size }));
          metadata = { text, attachments };
          const paths = i18n.agent.attachments(files.map(file => JSON.stringify(file.path)).join('\n'));
          if (text) attachmentPaths = paths;
          else input = paths;
          if (session.model?.input.includes('image') && !settingsManager.getBlockImages()) {
            for (const file of files) if (file.type) images.push(await originalImage(file));
          }
        }
        unsubscribe = session.subscribe(event => {
          if (metadata && event.type === 'message_end' && event.message.role === 'user') {
            if (!manager.getSessionName() && !manager.getBranch().some(entry => entry.type === 'message' && entry.message.role === 'user')) {
              manager.appendSessionInfo((text.trim() || files[0].name).slice(0, 64));
            }
            manager.appendCustomEntry(attachmentEntry, metadata);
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
        await session.prompt(input, {
          images: images.length ? images : undefined,
          preflightResult(result) {
            if (result === 'started' && run === 'stopping') {
              earlyAbort = session.abort().then(() => true, () => false);
            }
          },
        });
        if (earlyAbort && !(await earlyAbort)) throw new Error(i18n.errors.abortFailed);
        if (rejected) throw new ProviderAuthError();
        if (reason === 'error') throw new Error(i18n.errors.generationFailed);
        if (stopping() || reason === 'aborted') return 'stopped';
        return reason === 'length' ? 'truncated' : 'done';
      } finally {
        instructions = undefined;
        attachmentPaths = undefined;
        run = null;
        unsubscribe?.();
      }
    },
    async compact(focus?: string) {
      run = 'compacting';
      let aborted = false;
      const unsubscribe = session.subscribe(event => {
        if (event.type === 'compaction_end') aborted = event.aborted;
      });
      try {
        await advanced.sync();
        await session.compact(focus);
        return 'done' as const;
      } catch (error) {
        if (aborted) return 'stopped' as const;
        throw error;
      } finally {
        unsubscribe();
        run = null;
      }
    },
    async stop() {
      if (session.isCompacting) return session.abortCompaction();
      if (run === 'sending') run = 'stopping';
      if (!session.isIdle) await session.abort();
    },
    async close() {
      try { await session.extensionRunner.emit({ type: 'session_shutdown', reason: 'quit' }); }
      finally {
        advanced.dispose();
        session.dispose();
        await session.modelRuntime.dispose();
      }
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
    const settings = cwd ? settingsFor(cwd) : null;
    const providers = runtime.getProviders().map<Catalog['providers'][number]>(p => {
      const supports: ('oauth' | 'apikey')[] = [];
      if (p.auth?.oauth) supports.push('oauth');
      if (p.auth?.apiKey?.login) supports.push('apikey');
      const custom = describeManagedProvider(config, p.id);
      const runtimeModels = runtime.getModels(p.id);
      const models = runtimeModels.map(m => {
        const levels = getSupportedThinkingLevels(m);
        const defaultThinking = m.reasoning && levels.length ? automaticThinking(m, settings) : undefined;
        return {
          id: m.id, name: m.name || m.id, contextWindow: m.contextWindow, maxTokens: m.maxTokens,
          thinking: !!m.reasoning, levels, defaultThinking, image: m.input.includes('image'),
          selected: modelSelected(enabled, p.id, m.id),
          ...describeModel(config, p.id, m.id, m.cost),
          enabled: modelSelected(enabled, p.id, m.id) && available.has(JSON.stringify([p.id, m.id])),
        };
      });
      const connected = !!cwd && (runtime.hasConfiguredAuth(p.id) || models.some(m => available.has(JSON.stringify([p.id, m.id]))));
      const authMode = stored.get(p.id) === 'oauth' ? 'oauth' :
        stored.has(p.id) || supports.includes('apikey') ? 'apikey' : supports[0];
      const { local, ...details } = custom ?? {};
      const connection = connected ? local ? 'local' : authMode : undefined;
      return { ...details, id: p.id, name: p.name || p.id, supports, connected, authMode, connection,
        canAddModels: !!cwd && !!(custom || modelDefaults(config, p.id, runtimeModels)),
        removable: stored.has(p.id), models };
    });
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
