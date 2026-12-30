import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { body, json } from './http.ts';

type Prompt = {enabled: boolean; body: string};

export function validPrompt(value: unknown): value is Prompt {
  return !!value && typeof value === 'object' && 'enabled' in value && 'body' in value && typeof value.enabled === 'boolean' && typeof value.body === 'string' &&
    Object.keys(value).length === 2 && value.body.length <= 100000 && value.body.isWellFormed() && !value.body.includes('\0');
}

export function createPrompts(database: DatabaseSync, workspace: string, hasChat: (id: string) => Promise<boolean>) {
  database.exec(`CREATE TABLE IF NOT EXISTS prompts (
    workspace TEXT NOT NULL,
    chat TEXT NOT NULL,
    enabled INTEGER NOT NULL CHECK(enabled IN (0, 1)),
    body TEXT NOT NULL,
    PRIMARY KEY (workspace, chat)
  ) STRICT`);
  const read = database.prepare('SELECT enabled, body FROM prompts WHERE workspace = ? AND chat = ?');
  const write = database.prepare(`INSERT INTO prompts(workspace, chat, enabled, body) VALUES (?, ?, ?, ?)
    ON CONFLICT(workspace, chat) DO UPDATE SET enabled = excluded.enabled, body = excluded.body`);

  function get(dir: string, id: string) {
    const row = read.get(dir, id);
    return row ? { enabled: !!row.enabled, body: String(row.body) } : { enabled: true, body: '' };
  }

  function active(dir: string, id: string, prompt = get(dir, id)) {
    return prompt.enabled && prompt.body.trim() ? prompt.body : '';
  }

  function preview(id: string, initial?: Prompt) {
    return { system: active('', ''), project: active(workspace, ''), session: active(workspace, id, initial) };
  }

  return {
    preview,
    inherit(source: string, target: string) {
      const prompt = get(workspace, source);
      write.run(workspace, target, Number(prompt.enabled), prompt.body);
    },
    forSend(id: string, initial?: Prompt) {
      if (initial) write.run(workspace, id, Number(initial.enabled), initial.body);
      return preview(id, initial);
    },
    async handle(req: IncomingMessage, res: ServerResponse, params: URLSearchParams) {
      const scope = params.get('scope');
      const id = params.get('id');
      const validTarget = scope === 'session' ? id && params.size === 2 : params.size === 1 && ['system', 'project'].includes(scope ?? '');
      if (!validTarget) {
        return json(res, 400, { code: 'INVALID_INPUT' });
      }
      if (id && !await hasChat(id)) return json(res, 404, { code: 'NOT_FOUND' });
      const dir = scope === 'system' ? '' : workspace;
      if (req.method === 'POST') {
        const prompt = await body(req);
        if (!validPrompt(prompt)) return json(res, 400, { code: 'INVALID_INPUT' });
        write.run(dir, id ?? '', Number(prompt.enabled), prompt.body);
      } else if (req.method !== 'GET') return json(res, 405, { code: 'INVALID_INPUT' });
      return json(res, 200, get(dir, id ?? ''));
    },
  };
}
