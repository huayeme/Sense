import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('untrusted Markdown cannot inject scripts, active URLs or automatic remote images', async () => {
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
  const { renderMarkdown } = await import('../source/interface/markdown/parse.ts');
  const unsafe = renderMarkdown(
    '<script>hello</script>\n\n[link](javascript:alert)\n\n![image](https://example.org/pic.png)',
    2
  );
  assert.doesNotMatch(unsafe, /<script|href="javascript:|<img/i);
  assert.match(unsafe, /data-act="load-image"/);
});
