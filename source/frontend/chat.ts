import type { DraftFile, Actions, LoginEvent, Conversation, Direction, Turn, Part, ModelRef, Prompt, Thinking } from '../interface/index.ts';
import type { Accepted, Activity, End, History, Routes } from './api.d.ts';
import { cache, SupersededRead } from './cache.ts';
import { request, requestJson, RequestRejected } from './session.ts';

export const answer: Actions['answer'] = async (id, value, signal) => requestJson('provider-answer', { id, value }, signal);
export const commandMcp: Actions['commandMcp'] = (id, action, name, signal, onEvent) =>
  request('mcp/command', { id, action, name }, signal, {
    async stream(response) { await readStream<LoginEvent, {type: 'end'}>(response, onEvent); },
  });
export const login: Actions['login'] = async (provider, method, signal, onEvent) => {
  await request('provider-login', { provider, method }, signal, {
    async stream(response) { await readStream<LoginEvent, {type: 'end'}>(response, onEvent); },
  });
  cache.invalidate('models');
};
export async function list() {
  // Unlike a page tied to an old cursor, the workspace still needs the latest list.
  for (;;) {
    try { return await cache.read(['chats'], () => requestJson('chats', undefined, AbortSignal.timeout(15000))); }
    catch (error) { if (!(error instanceof SupersededRead)) throw error; }
  }
}
export const stop = (id: string) => requestJson('stop', { id });

export function historyOf(scope: (string | undefined)[], direction: Direction | 'around' | 'since' | null, cursor?: string,
  force = false, signal?: AbortSignal) {
  const params = new URLSearchParams({ id: scope[2]! });
  if (direction && cursor) params.set(direction, cursor);
  const key = direction ? [...scope, direction, cursor] : scope;
  return cache.read(key, () => {
    const timeout = AbortSignal.timeout(15000);
    return requestJson(`chat?${params}`, undefined, signal ? AbortSignal.any([signal, timeout]) : timeout);
  }, { force });
}

const uploaded = new WeakMap<File, Routes[`upload?${string}`][1]>();

export async function upload(files: DraftFile[], id: string | undefined, signal: AbortSignal) {
  const tokens: string[] = [];
  let chat = id ?? files.map(file => file instanceof File ? uploaded.get(file)?.chat : undefined).find(Boolean);
  for (const file of files) {
    if (!(file instanceof File)) {
      tokens.push(file.token);
      continue;
    }
    let record = uploaded.get(file);
    if (!record || record.chat !== chat) {
      const params = new URLSearchParams({ name: file.name });
      if (chat) params.set('id', chat);
      try {
        record = await requestJson(`upload?${params}`, file, signal);
      } catch {
        signal.throwIfAborted();
        throw new Error('UPLOAD_FAILED');
      }
      uploaded.set(file, record);
      chat = record.chat;
    }
    tokens.push(record.token);
  }
  return tokens;
}

export function readReceipt(key: string) {
  return requestJson(`send?key=${key}`, undefined, AbortSignal.timeout(15000));
}

export async function receipt(key: string, onId: (id: string) => void) {
  for (;;) {
    const result = await readReceipt(key);
    if (result.status === 'unknown' || !result.id) return 'unknown';
    onId(result.id);
    if (result.status !== 'running') return result.status;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
}

export async function send(key: string, id: string | null, text: string, model: ModelRef, initialPrompt: Prompt | undefined,
  attachments: string[], thinking: Thinking | undefined, onId: (id: string) => void, onEvent: (event: Activity) => void,
  signal?: AbortSignal): Promise<End | Accepted> {
  return request('send', { key, id, text, model, initialPrompt, attachments, thinking, detached: true }, signal, {
    async stream(response) {
      if (response.status === 202) {
        const receipt = await response.json();
        if (!receipt?.id || !receipt.cursor || receipt.status !== 'running') throw new Error('DISCONNECTED');
        onId(receipt.id);
        return { type: 'accepted', id: receipt.id, cursor: receipt.cursor };
      }
      return readStream<Activity | {type: 'chat'; id: string}, End>(response, event => {
        if (event.type === 'chat') onId(event.id);
        else onEvent(event);
      });
    },
  });
}

type Progress = LoginEvent | Activity | {type: 'chat'; id: string};
async function readStream<T extends Progress, E extends {type: 'end'}>(response: Response, onEvent: (event: T) => void): Promise<E> {
  if (!response.body) throw new Error('DISCONNECTED');
  let buffer = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const event: T | E | { type: 'error'; code: string } = JSON.parse(line);
      if (event.type === 'error') throw new RequestRejected(event.code);
      if (event.type === 'end') return event;
      onEvent(event);
    }
  }
  throw new Error('DISCONNECTED');
}

export function applyEvent(turn: Turn, event: Exclude<Activity, {type: 'compaction'}>) {
  if (event.type === 'result') {
    const tool = turn.parts.findLast(part => part.role === 'tool' && part.id === event.id);
    if (tool) Object.assign(tool, { status: event.status, text: event.text });
    return tool;
  }
  const role = event.type === 'delta' ? 'assistant' : event.type;
  if (role === 'assistant') turn.answer += event.text;
  const last = turn.parts.at(-1);
  if (role !== 'tool' && last?.role === role) {
    last.text += event.text;
    return last;
  }
  const part: Part = event.type === 'tool' ? { ...event, role: 'tool' } : { ...event, role: event.type === 'delta' ? 'assistant' : 'thinking' };
  turn.parts.push(part);
  return part;
}

export function toTurns({ messages, paging, truncated }: Pick<History, 'messages' | 'paging' | 'truncated'>) {
  const turns: Turn[] = [];
  function newTurn(question?: string, attachments?: Turn['attachments']): Turn {
    const parts: Part[] = [];
    return { question, attachments, answer: '', parts };
  }
  for (const message of messages) {
    const { role, text, attachments } = message;
    if (role === 'user') turns.push(newTurn(text, attachments?.map(file => ({
      ...file, previewUrl: '../api/preview?token=' + encodeURIComponent(file.token),
    }))));
    else {
      if (!turns.length) turns.push(newTurn());
      const turn = turns[turns.length - 1];
      turn.parts.push(message);
      if (role === 'assistant') turn.answer += (turn.answer ? '\n\n' : '') + text;
    }
  }
  for (const [index, turn] of turns.entries()) {
    turn.id = paging.ids[index];
    if (truncated?.includes(turn.id)) turn.truncated = true;
  }
  return turns;
}

export function mergeTurns(item: Conversation, turns: Turn[], paging: History['paging'], direction?: Direction) {
  const old = item.turns ?? [];
  const byId = new Map(old.map(turn => [turn.id, turn]));
  let updated = false;
  const incoming = turns.map(turn => {
    const prior = byId.get(turn.id);
    const last = old.at(-1);
    if (!direction && last?.pending && turn === turns.at(-1) && (last === prior ||
      ((!last.id || last.id.startsWith('pending-')) && last.question === turn.question))) {
      // Keep the React key (including expanded tools) when an optimistic turn
      // gains a durable id, receives a snapshot or becomes final.
      Object.assign(last, turn, { pending: turn.pending, truncated: turn.truncated });
      updated = true;
      return last;
    }
    return prior && JSON.stringify(prior) === JSON.stringify(turn) ? prior : turn;
  });
  let next: Turn[], before: Conversation['before'] = paging.before, after: Conversation['after'] = paging.after;
  if (direction === 'before' || direction === 'after') {
    const added = incoming.filter(turn => !byId.has(turn.id));
    if (direction === 'before') {
      next = [...added, ...old];
      after = item.after;
    } else {
      next = [...old, ...added];
      before = item.before;
    }
  } else {
    const overlap = old.findIndex(turn => turn.id === incoming[0]?.id);
    if (overlap > 0 && before) {
      next = [...old.slice(0, overlap), ...incoming];
      before = item.before;
    } else next = incoming;
  }
  const changed = updated || !item.turns || old.length !== next.length || next.some((turn, i) => turn !== old[i]) ||
    item.before !== before || item.after !== after;
  if (changed) Object.assign(item, { turns: next, before, after });
  return changed;
}
