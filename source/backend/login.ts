import type { ServerResponse } from 'node:http';
import type { LoginInteraction, LoginPrompt } from '../adapter/index.ts';
import { randomUUID } from 'node:crypto';
import { ChatError, loginProvider } from '../adapter/index.ts';

type LoginEvent = {type: 'waiting' | 'end'} | ({type: 'notice'} & Parameters<LoginInteraction['show']>[0])
  | ({type: 'prompt'; id: string} & LoginPrompt);

export function createLogins(onSuccess: () => void, workspace?: string) {
  const answers = new Map<string, (value: string) => void>();
  const active = new Set<string>();
  async function stream(res: ServerResponse, run: (interaction: LoginInteraction) => Promise<void>) {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(3 * 60_000)]);
    res.once('close', () => controller.abort());
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
    function emit(event: LoginEvent) {
      if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
    }
    const heartbeat = setInterval(() => emit({type: 'waiting'}), 20000);
    try {
      await run({
        signal,
        show: notice => emit({ type: 'notice', ...notice }),
        async ask(step, cancel) {
          cancel.throwIfAborted();
          const id = randomUUID();
          const { promise, resolve, reject } = Promise.withResolvers<string>();
          const abort = () => reject(cancel.reason);
          cancel.addEventListener('abort', abort, { once: true });
          answers.set(id, resolve);
          try {
            emit({ type: 'prompt', id, ...step });
            return await promise;
          } finally {
            answers.delete(id);
            cancel.removeEventListener('abort', abort);
          }
        },
      });
      emit({ type: 'end' });
      res.end();
    } finally {
      controller.abort();
      clearInterval(heartbeat);
    }
  }
  return {
    stream,
    answer(id: unknown, value: unknown) {
      if (typeof id !== 'string') throw new ChatError('INVALID_INPUT', 'provider');
      const resolve = answers.get(id);
      if (!resolve || typeof value !== 'string') throw new ChatError('INVALID_INPUT', 'provider');
      answers.delete(id);
      resolve(value);
    },
    async start({ provider, method }: Record<string, unknown>, res: ServerResponse) {
      if (typeof provider === 'string' && active.has(provider)) throw new ChatError('BUSY', 'provider');
      if (typeof provider === 'string') active.add(provider);
      try {
        await stream(res, async interaction => {
          if (typeof provider !== 'string' || (method !== 'apikey' && method !== 'oauth')) throw new ChatError('INVALID_INPUT', 'provider');
          await loginProvider(provider, method, interaction, workspace);
          onSuccess();
        });
      } finally {
        if (typeof provider === 'string') active.delete(provider);
      }
    },
  };
}
