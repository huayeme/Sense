import assert from 'node:assert/strict';
import test from 'node:test';
import { historyPage } from './history-page.ts';

const branch = Array.from({ length: 95 }, (_, i) => [
  { type: 'custom', id: `meta${i}` },
  { type: 'message', id: `q${i}`, message: { role: 'user' } },
  { type: 'message', id: `a${i}`, message: { role: 'assistant', content: [] } },
]).flat();
const page = options => historyPage(branch, options, entries => entries);

test('history pages preserve turn boundaries and attachment metadata in both directions', () => {
  let current = page({});
  assert.equal(current.paging.ids.length, 20);
  assert.equal(current.paging.after, null);
  const messages = [...current.messages];
  while (current.paging.before) {
    current = page({ before: current.paging.before });
    messages.unshift(...current.messages);
  }
  assert.deepEqual(messages, branch);
  assert.equal(current.paging.ids.length, 15);
  const next = page({ after: current.paging.after });
  assert.equal(next.messages[0].id, 'meta15');
  assert.equal(next.paging.ids[0], 'q15');
});

test('dense history windows are contiguous in both directions and never split a tool from its turn', () => {
  const dense = Array.from({ length: 12 }, (_, i) => [
    { type: 'custom', id: `meta${i}` },
    { type: 'message', id: `q${i}`, message: { role: 'user', content: `ask ${i}` } },
    { type: 'message', id: `a${i}`, message: { role: 'assistant', content:
      Array.from({ length: i === 6 ? 200 : 21 }, () => ({ type: 'toolCall' })) } },
    { type: 'message', id: `r${i}`, message: { role: 'toolResult', content: [
      { type: 'text', text: i === 2 ? 'x'.repeat(200000) : 'ok' },
    ] } },
  ]).flat();
  const read = query => historyPage(dense, query, entries => entries);
  const last = read({});
  assert.ok(last.paging.before && last.paging.ids.length < 4);
  assert.equal(last.paging.ids.at(-1), 'q11');
  const all = [...last.messages];
  let current = last;
  while (current.paging.before) {
    current = read({ before: current.paging.before });
    assert.ok(current.paging.ids.length && current.messages.length === current.paging.ids.length * 4);
    all.unshift(...current.messages);
  }
  assert.deepEqual(all, dense);
  const forward = [...current.messages];
  while (current.paging.after) {
    current = read({ after: current.paging.after });
    forward.push(...current.messages);
  }
  assert.deepEqual(forward, dense);
  for (const id of ['q2', 'q6']) assert.deepEqual(read({ around: id }).paging.ids, [id]);
  assert.deepEqual(read({ since: 'q6' }).messages, dense.slice(6 * 4));
  assert.deepEqual(read({ limit: 12 }).messages, dense);
});

test('live recovery includes the changing turn and new replies but not a whole cached page', () => {
  const latest = page({ since: 'q94' });
  assert.deepEqual(latest.paging.ids, ['q94']);
  assert.equal(latest.messages[0].id, 'meta94');
  assert.deepEqual(page({ since: 'q92' }).paging.ids, ['q92', 'q93', 'q94']);
  assert.deepEqual(page({ since: 'q1' }), page({}));
  assert.deepEqual(page({ since: 'gone' }), page({}));
});

test('history restores around a stable entry or falls back to the latest page', () => {
  assert.equal(page({ around: 'q40' }).paging.ids[10], 'q40');
  assert.deepEqual(page({ around: 'gone' }), page({}));
  assert.equal(page({ before: 'gone' }), null);
  assert.equal(page({ after: 'gone' }), null);
  assert.deepEqual(historyPage([], {}, () => assert.fail()).messages, []);
});
