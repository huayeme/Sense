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

test('tool cards render text content without protocol fields', () => {
  const result = { content: [{ type: 'text', text: 'All checks passed.' }], details: { internal: true } };
  const html = activityPanel([{ type: 'tool', name: 'bash', args: { command: 'test' }, result }], modes);
  assert.match(html, /执行命令/);
  assert.match(html, /All checks passed/);
  assert.doesNotMatch(html, /internal|"content"|"type"/);
});
