import type { DatabaseSync } from 'node:sqlite';
import type { searchSources } from '../adapter/index.ts';

// The connection belongs to a single workspace. Its temporary index stays in memory.
export function createSearch(db: DatabaseSync, sources: () => ReturnType<typeof searchSources>) {
  db.exec(`CREATE TEMP TABLE searchable(chat TEXT, turn TEXT, role TEXT, content TEXT, folded TEXT);
    CREATE INDEX temp.search_chat ON searchable(chat)`);
  const revisions = new Map<string, string>();
  const remove = db.prepare('DELETE FROM searchable WHERE chat=?');
  const insert = db.prepare('INSERT INTO searchable VALUES(?,?,?,?,?)');
  function discard(id: string) {
    revisions.delete(id);
    remove.run(id);
  }
  async function refresh() {
    const entries = await sources();
    const rows = entries.filter(row => row !== null);
    const current = new Map(rows.map(row => [row.id, row]));
    for (const id of revisions.keys()) if (!current.has(id)) discard(id);
    for (const row of rows) {
      if (revisions.get(row.id) === row.revision) continue;
      // Never serve a previous revision after losing access to this record.
      discard(row.id);
      let page;
      try { page = row.read(); }
      catch { current.delete(row.id); continue; }
      const { messages, paging } = page;
      const add = (turn: string, role: string, content: string) => {
        if (content) insert.run(row.id, turn, role, content, content.toLowerCase());
      };
      add('', 'title', row.title);
      let index = -1, answer = '';
      for (const message of messages) {
        if (message.role === 'user') {
          if (answer) add(paging.ids[index], 'assistant', answer);
          answer = '';
          add(paging.ids[++index], 'user', message.text);
        } else {
          if (index < 0) index = 0;
          if (message.role === 'assistant') answer += message.text;
        }
      }
      if (answer) add(paging.ids[index], 'assistant', answer);
      revisions.set(row.id, row.revision);
    }
    if (entries.length && !current.size) throw new Error('HISTORY_UNAVAILABLE');
    return { rows: current, partial: current.size < entries.length };
  }
  let pending: ReturnType<typeof refresh> | undefined;
  return async (query: string) => {
    const { rows, partial } = await (pending ??= refresh().finally(() => { pending = undefined; }));
    const words = [...new Set(query.toLowerCase().trim().split(/\s+/))];
    const match = db.prepare(`SELECT chat,turn,role,content FROM searchable WHERE ${words.map(() => 'instr(folded,?)>0').join(' AND ')}`);
    const hits = match.all(...words).map(hit => {
      const { id, title, updatedAt } = rows.get(String(hit.chat))!;
      const content = String(hit.content);
      const start = Math.max(0, content.toLowerCase().indexOf(words[0]) - 12);
      return { id, title, updatedAt, turn: hit.turn, role: hit.role, text: content.slice(start, start + 160) };
    }).sort((a, b) => b.updatedAt - a.updatedAt);
    return { hits, partial };
  };
}
