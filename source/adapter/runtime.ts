import { access, constants, lstat, mkdir, realpath } from 'node:fs/promises';
import { delimiter, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18n } from './i18n.ts';

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const sdkName = '@earendil-works/pi-coding-agent';
const modules = join(projectRoot, 'node_modules');
const commands = join(import.meta.dirname, 'bin');
const inherited = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'SHELL', 'USER', 'USERNAME', 'LOGNAME', 'PWD',
  'LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH', 'LANG', 'LANGUAGE', 'TZ', 'TERM', 'COLORTERM', 'NO_COLOR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY',
  'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
]);
let runtime: ReturnType<typeof initialize> | undefined;

async function localPath(path: string, directory = true) {
  if (directory) await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT' || directory) throw error;
  });
  if (info && (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1))) {
    throw new Error(i18n.agent.invalidPath(path));
  }
  return path;
}

async function checkInstallation() {
  try {
    for (const name of ['pi-coding-agent', 'pi-ai/compat', 'pi-agent-core', 'pi-schema', 'pi-telemetry', 'pi-codemode', 'pi-mcp', 'pi-tui']) {
      const directory = join(modules, '@earendil-works', name.split('/')[0]);
      const entry = await realpath(fileURLToPath(import.meta.resolve(`@earendil-works/${name}`)));
      if (!entry.startsWith(directory + sep)) throw new Error();
    }
    for (const [name, target] of [['pi', `${sdkName}/dist/bundle/cli.js`], ['pi-ai', '@earendil-works/pi-ai/dist/cli.js']]) {
      const command = join(commands, name);
      const binary = join(modules, '.bin', name);
      if (await realpath(command) !== command || await realpath(binary) !== join(modules, target)) throw new Error();
      await access(command, constants.X_OK);
      await access(binary, constants.X_OK);
    }
  } catch {
    throw new Error(i18n.agent.packageMissing);
  }
}

async function initialize(root: string) {
  const base = await realpath(root);
  if (base !== resolve(projectRoot) && !base.startsWith(projectRoot)) throw new Error(i18n.agent.isolation);
  await checkInstallation();
  const packageDir = join(modules, sdkName);
  const agentDir = await localPath(join(base, 'agent'));
  const temp = await localPath(join(base, 'temp'));
  const home = await localPath(join(agentDir, 'home'));
  // An unavailable optional skill root is isolated by the resource resolver. Never
  // follow it, and don't make unrelated chat and model operations depend on it.
  await localPath(join(agentDir, 'skills')).catch(() => undefined);
  for (const name of ['sessions', 'extensions', 'prompts', 'themes', 'bin']) {
    await localPath(join(agentDir, name));
  }
  for (const name of ['auth.json', 'settings.json', 'models.json', 'models-store.json', 'mcp.json', 'mcp-auth.json']) {
    await localPath(join(agentDir, name), false);
  }
  for (const name of Object.keys(process.env)) {
    if (!inherited.has(name.toUpperCase()) && !name.startsWith('LC_')) delete process.env[name];
  }
  const path = new Set([commands, join(agentDir, 'bin'), join(modules, '.bin')]);
  for (const entry of (process.env.PATH ?? '').split(delimiter)) if (entry) path.add(entry);
  Object.assign(process.env, {
    PATH: [...path].join(delimiter),
    PI_CODING_AGENT_DIR: agentDir,
    PI_CODING_AGENT_SESSION_DIR: join(agentDir, 'sessions'),
    PI_PACKAGE_DIR: packageDir,
    HOME: home, USERPROFILE: home,
    TMPDIR: temp, TMP: temp, TEMP: temp,
  });
  const sdk = await import('@earendil-works/pi-coding-agent');
  if (sdk.getAgentDir() !== agentDir || sdk.getPackageDir() !== packageDir) throw new Error(i18n.agent.isolation);
  return { sdk, agentDir };
}

export async function agentRuntime(root?: string) {
  runtime ??= initialize(root ?? projectRoot).catch((error: unknown) => {
    runtime = undefined;
    throw error;
  });
  const result = await runtime;
  if (root && join(root, 'agent') !== result.agentDir) throw new Error(i18n.agent.isolation);
  return result;
}
