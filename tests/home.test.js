import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityPanel } from '../source/interface/components/activities.js';

const modes = { thinking: 'collapsed', tools: 'expanded' };
test('activity rows keep commands with the action and separate the result and changes', () => {
  const html = activityPanel(
    [
      { type: 'thinking', text: 'A < B', seconds: 2 },
      { type: 'tool', name: 'bash', args: { command: 'npm test' }, result: 'not ok', status: 'failed' },
      {
        type: 'tool',
        name: 'edit',
        args: { path: 'x.txt', edits: [{ oldText: 'a', newText: 'b' }] },
        status: 'done',
      },
    ],
    modes
  );
  assert.match(html, /data-tool="thinking" aria-expanded="false"/);
  assert.match(html, /data-tool="bash" aria-expanded="true"/);
  assert.match(html, />npm test<[^]*?<\/button>\s*<div class="step"><pre class="block">not ok<\/pre>/);
  assert.match(html, /class="change before"/);
  assert.match(html, /class="change after"/);
  assert.match(html, /class="activity-row failed"/);
  assert.match(html, /A &lt; B/);
});

test('tool and extension output is text, never untrusted markup', () => {
  const parts = ['ls', 'grep', 'find', 'read', 'write', 'powershell', 'browser', 'schedule', 'other'].map(
    (name) => ({
      name,
      type: 'tool',
      args: { content: '<img>', command: '<img>', path: '<img>', pattern: '<img>' },
      result: '<img>',
      status: 'done',
    })
  );
  const html = activityPanel(parts, modes);
  assert.equal(html.match(/data-tool=/g).length, parts.length);
  assert.doesNotMatch(html, /<img>/);
  assert.match(html, /&lt;img&gt;/);
  assert.equal(activityPanel(parts, { ...modes, tools: 'hidden' }), '');
});

function listing(name, text, details, status = 'done') {
  const result = { content: [{ type: 'text', text }], details };
  return activityPanel([{ type: 'tool', name, args: { path: '.', pattern: 'foo' }, result, status }], modes);
}

test('Pi empty results are successful, not matches or filenames', () => {
  for (const [name, message, label] of [
    ['grep', 'No matches found', '未找到匹配内容'],
    ['find', 'No files found matching pattern', '未找到匹配文件'],
    ['ls', '(empty directory)', '目录为空'],
  ]) {
    for (const text of [message, '', message + '\r\n']) {
      const html = listing(name, text);
      assert.match(html, /activity-row done/);
      assert.ok(html.includes(label));
      assert.doesNotMatch(html, /处匹配|<li>|No matches|No files|empty directory/);
    }
    assert.ok(listing(name, message, undefined, 'failed').includes(message));
    for (const state of ['running', 'stopped']) assert.ok(!listing(name, '', undefined, state).includes(label));
  }
});

test('only complete, unambiguous results have a count; notices never become files', () => {
  assert.match(listing('find', 'foo.js\r\nfoo.txt'), /2 处匹配/);
  assert.match(listing('grep', 'a:1: No matches found\nb:4: foo'), /2 处匹配/);
  assert.match(listing('ls', '(empty directory)\nfoo'), /<span>\(empty directory\)<\/span>/);
  assert.doesNotMatch(listing('grep', 'a-1- context\na:2: foo\na-3- context'), /处匹配/);
  assert.doesNotMatch(listing('grep', 'a:2: foo', { matchLimitReached: 1 }), /处匹配/);
  assert.doesNotMatch(listing('grep', 'a:2: foo', undefined, 'running'), /处匹配/);
  for (const name of ['ls', 'find', 'grep']) {
    const line = name === 'grep' ? 'a:2: foo' : 'foo.txt';
    const html = listing(name, line + '\n\n[50KB limit reached]', { truncation: { truncated: true } });
    assert.match(html, /50KB limit reached/);
    assert.doesNotMatch(html, /处匹配|<li>[^]*limit reached[^]*<\/li>/);
  }
});

test('tool cards render text content without protocol fields', () => {
  const result = { content: [{ type: 'text', text: 'All checks passed.' }], details: { internal: true } };
  const html = activityPanel([{ type: 'tool', name: 'bash', args: { command: 'test' }, result }], modes);
  assert.match(html, /执行命令/);
  assert.match(html, /All checks passed/);
  assert.doesNotMatch(html, /internal|"content"|"type"/);
});
