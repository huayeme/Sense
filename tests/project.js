import { agentRuntime } from '../source/adapter/runtime.ts';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Node runs after hooks in registration order. Release resources in reverse order
// so each server closes its database before Windows removes the project.
const cleanups = new WeakMap();

function cleanup(t) {
  let stack = cleanups.get(t);
  if (!stack) {
    stack = new AsyncDisposableStack();
    cleanups.set(t, stack);
    t.after(() => stack.disposeAsync());
  }
  return stack;
}

export function trackServer(t, server) {
  let closing;
  const close = () => closing ??= new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
  cleanup(t).defer(close);
  return close;
}

export async function project(t) {
  const temp = fileURLToPath(new URL('../temp/', import.meta.url));
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'site-'));
  cleanup(t).defer(() => rm(root, { recursive: true, force: true }));
  return { root, file: join(root, 'config.json') };
}

export async function isolateAgent(t) {
  const { root } = await project(t);
  await agentRuntime(root);
}
