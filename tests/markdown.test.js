import assert from 'node:assert/strict';
import { test } from 'node:test';
import { i18n } from '../source/interface/i18n/index.ts';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('Markdown renders GFM, CJK, formulas, highlighted code and footnotes, not arbitrary HTML', async () => {
  const globals = {};
  const pi = '../node_modules/@earendil-works/pi-coding-agent/dist/core/export-html/vendor';
  for (const path of [
    `${pi}/marked.min.js`,
    `${pi}/marked-cjk-friendly.min.js`,
    `${pi}/highlight.min.js`,
    '../vendor/powershell.js',
    '../vendor/marked-footnote/dist/index.umd.js',
    '../vendor/katex/dist/katex.min.js',
  ]) {
    runInNewContext(readFileSync(new URL(path, import.meta.url), 'utf8'), globals, { filename: path });
  }
  for (const key of ['hljs', 'marked', 'markedCjkFriendly', 'markedFootnote', 'katex'])
    globalThis[key] = globals[key];
  globalThis.ResizeObserver = class {};
  const { renderMarkdown } = await import('../source/interface/components/markdown.ts');
  const emphasis = i18n.chat.favorite;
  const output = renderMarkdown(
    i18n.chat.message + '**' + emphasis + '**' + i18n.chat.send + '[^n]\n\n| a | b |\n|---|---|\n|1|2|\n\n$x^2$\n\n```js\nconst a=42;\n```\n\n[^n]: note',
    1
  );
  assert.ok(output.includes(`<strong>${emphasis}</strong>`));
  for (const pattern of [/<table>/, /class="katex"/, /hljs-keyword/, /fn-1-/])
    assert.match(output, pattern);
  const unsafe = renderMarkdown(
    '<script>hello</script>\n\n[link](javascript:alert)\n\n![image](https://example.org/pic.png)',
    2
  );
  assert.doesNotMatch(unsafe, /<script|href="javascript:|<img/i);
  assert.match(unsafe, /data-act="load-image"/);
  assert.match(renderMarkdown('```mermaid\nflowchart LR\nA --> B\n```', 3), /data-diagram/);
});
