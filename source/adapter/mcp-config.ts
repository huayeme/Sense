import type { LoadedMcpConfig, McpExposure, McpServerConfig } from '@earendil-works/pi-coding-agent';
import { mcpNamespace, validateMcpServerConfig } from '@earendil-works/pi-mcp';
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

type Fields = Record<string, unknown>;
const modes = { codemode: true, deferred: true, direct: true, hidden: true } satisfies Record<McpExposure, boolean>;

function record(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function exposure(value: unknown): McpExposure | undefined {
  if (value === 'codemode-deferred') return 'codemode';
  return typeof value === 'string' && Object.hasOwn(modes, value) ? value as McpExposure : undefined;
}

// pi-mcp validates transports and OAuth. Pi's credential and tool policies are application fields.
function serverConfig(name: string, value: unknown): McpServerConfig | string {
  const result = validateMcpServerConfig(name, value, {
    checkMetadataDocumentCallback(callback) {
      if (!callback) return;
      const url = new URL(callback);
      if (url.hostname === '[::1]' || url.pathname !== '/callback') return 'Invalid Pi OAuth metadata callback';
    },
  });
  if (result.kind === 'invalid') return result.error;
  if ('url' in result.config && 'command' in result.config) return `Conflicting transports for ${name}`;
  const { auth, toolExposure } = result.config;
  if (result.kind === 'http' && auth !== undefined) {
    const url = new URL(result.config.url);
    if (!record(auth) || typeof auth.provider !== 'string' || !auth.provider ||
        (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      return `Invalid provider authentication for ${name}`;
    }
  }
  const config = { ...result.config };
  if (config.exposure !== undefined) {
    const mode = exposure(config.exposure);
    if (!mode) return `Invalid exposure for ${name}`;
    config.exposure = mode;
  }
  if (toolExposure !== undefined) {
    if (!record(toolExposure)) return `Invalid tool exposure for ${name}`;
    const entries = Object.entries(toolExposure).map(([tool, mode]) => [tool, exposure(mode)] as const);
    if (entries.some(([, mode]) => !mode)) return `Invalid tool exposure for ${name}`;
    config.toolExposure = Object.fromEntries(entries);
  }
  return config as McpServerConfig;
}

// Only the global file is trusted. Keep the raw document separate from the runtime's normalized entries.
function read(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1)) throw new Error('Invalid MCP configuration file');
  const text = info ? readFileSync(path, 'utf8').replace(/^\uFEFF/, '') : '{}';
  const document: unknown = JSON.parse(text);
  if (!record(document) || (document.mcpServers !== undefined && !record(document.mcpServers))) {
    throw new Error('Invalid MCP configuration');
  }
  const entries = document.mcpServers ?? {};
  const config: LoadedMcpConfig = { servers: [], errors: [] };
  const automatic = document.autoEnableCodemode;
  if (typeof automatic === 'boolean') config.autoEnableCodemode = automatic;
  else if (automatic !== undefined) config.errors.push('autoEnableCodemode must be a boolean');
  const namespaces = new Set<string>();
  for (const [name, raw] of Object.entries(entries)) {
    const server = serverConfig(name, raw);
    const namespace = mcpNamespace(name);
    if (typeof server === 'string') config.errors.push(server);
    else if (namespaces.has(namespace)) config.errors.push(`Conflicting MCP server name: ${name}`);
    else {
      namespaces.add(namespace);
      config.servers.push({ name, config: server, source: path, scope: 'global' });
    }
  }
  return { document, entries, config, indent: /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ' };
}

export function loadMcpConfig(path: string): LoadedMcpConfig {
  try { return read(path).config; }
  catch { return { servers: [], errors: ['Cannot read mcp.json'] }; }
}

export function changeMcpConfig(path: string, { action, name, value }: Fields) {
  if (typeof name !== 'string' || !name) return false;
  const { document, entries, config, indent } = read(path);
  if (action === 'add') {
    if (Object.keys(entries).some(key => mcpNamespace(key) === mcpNamespace(name))) return false;
    const server = serverConfig(name, value);
    if (typeof server === 'string') return false;
    document.mcpServers = { ...entries, [name]: server };
  } else {
    const entry = entries[name];
    if (!config.servers.some(server => server.name === name) || !record(entry)) return false;
    if (action === 'remove') delete entries[name];
    else if (action === 'enabled' && typeof value === 'boolean') {
      if (value) delete entry.enabled;
      else entry.enabled = false;
    } else if (action === 'exposure' && typeof value === 'string' && Object.hasOwn(modes, value)) {
      if (value === 'codemode') delete entry.exposure;
      else entry.exposure = value;
    } else return false;
  }
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(document, null, indent) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temp, path);
  } finally { rmSync(temp, { force: true }); }
  return true;
}
