import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSearch } from './search.ts';

test('history isolates stat and read failures, drops stale hits and retries missing records', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const record = id => ({ id, title: id, revision: '1', updatedAt: 0,
    read: () => ({ messages: [{ role: 'user', text: 'match' }], paging: { ids: ['turn'] } }) });
  const a = record('a'), b = record('b');
  let rows = [a, b];
  const search = createSearch(db, async () => rows);
  assert.equal((await search('match')).hits.length, 2);
  const broken = { ...a, revision: '2', read() { throw new Error('NOT_FOUND'); } };
  for (const missing of [broken, null]) {
    rows = [missing, b];
    const result = await search('match');
    assert.deepEqual(result.hits.map(hit => hit.id), ['b']);
    assert.equal(result.partial, true);
    assert.deepEqual(await search('absent'), { hits: [], partial: true });
    rows = [a, b];
    assert.equal((await search('match')).hits.length, 2);
  }
  rows = [broken, null];
  await assert.rejects(search('match'));
  rows = [];
  assert.deepEqual(await search('match'), { hits: [], partial: false });
});
