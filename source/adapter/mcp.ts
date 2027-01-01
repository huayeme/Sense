import type { AgentSession, ExtensionCommandContext, InlineExtension } from '@earendil-works/pi-coding-agent';
import type { LoginInteraction } from './index.ts';
import { join } from 'node:path';
import { mcpNamespace } from '@earendil-works/pi-mcp';
import { changeMcpConfig, loadMcpConfig } from './mcp-config.ts';
import { agentRuntime } from './runtime.ts';

const { sdk, agentDir } = await agentRuntime();
const file = join(agentDir, 'mcp.json');

export function mcpExtensions(openUrl: (url: string) => void): InlineExtension[] {
  return [
    { name: 'codemode', builtin: true, replaceable: true, factory: sdk.createCodemodeExtension() },
    { name: 'tool-search', builtin: true, replaceable: true, factory: sdk.createToolSearchExtension() },
    // The browser belongs to the user, not to the server running Pi.
    { name: 'mcp', builtin: true, replaceable: true, factory: sdk.createMcpExtension({ openUrl, loadConfig: () => loadMcpConfig(file) }) },
  ];
}

export function settings() {
  const { servers, errors } = loadMcpConfig(file);
  return {
    errors,
    servers: servers.map(({ name, config }) => ({
      name, transport: 'url' in config ? 'http' : 'stdio', enabled: config.enabled !== false,
      exposure: config.exposure ?? 'codemode', description: config.description,
    })),
  };
}

export function configure(change: Record<string, unknown>) {
  return changeMcpConfig(file, change);
}

function mcpCommand(session: AgentSession) {
  const command = session.extensionRunner.getCommand('mcp');
  return command?.sourceInfo.path === 'builtin:mcp' ? command : undefined;
}

// Pi supplies the live connection states and eligible servers in /mcp completions.
export async function connections(session: AgentSession) {
  const command = mcpCommand(session);
  if (!command) return null;
  // The native status command waits for the initial connection attempts, including after /reload.
  await command.handler('', session.extensionRunner.createCommandContext());
  const servers = await command.getArgumentCompletions?.('reconnect ') ?? [];
  const login = await command.getArgumentCompletions?.('login ') ?? [];
  const tools = session.getAllTools();
  return servers.map(({ label: name, description }) => ({
    name, state: description, oauth: login.some(item => item.label === name),
    tools: tools.filter(tool => tool.namespace?.name === mcpNamespace(name))
      .map(({ name, description, exposure }) => ({ name, description, exposure })),
  }));
}

export type McpAction = 'login' | 'logout' | 'reconnect';
export async function execute(session: AgentSession, action: McpAction, name: string, interaction: LoginInteraction) {
  const command = mcpCommand(session);
  if (!command || !['login', 'logout', 'reconnect'].includes(action)) return false;
  const choices = await command.getArgumentCompletions?.(`${action} `);
  if (!choices?.some(item => item.label === name)) return false;
  const base = session.extensionRunner.createCommandContext();
  let failed = false;
  // Scope UI callbacks to this command; other extension events keep the session's normal UI.
  const ui: ExtensionCommandContext['ui'] = {
    ...base.ui,
    notify(text, type) {
      if (type === 'error' || type === 'warning') failed = true;
      interaction.show({ text });
    },
    async input(label, hint, options) {
      const signals = [interaction.signal, options?.signal].filter((s): s is AbortSignal => !!s);
      const signal = AbortSignal.any(signals);
      try { return await interaction.ask({ label, hint, secret: true }, signal); }
      catch (error) { if (!signal.aborted) throw error; }
    },
  };
  const ctx: ExtensionCommandContext = Object.create(base, {
    ui: { value: ui }, mode: { value: 'rpc' }, hasUI: { value: true },
  });
  await command.handler(`${action} ${name}`, ctx);
  return !failed;
}
