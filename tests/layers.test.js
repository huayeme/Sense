import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// Cross-layer imports are limited to the two public contracts. HTTP is not an import.
function allowed(file, specifier) {
  const layer = file.split('/')[1];
  if (specifier.startsWith('node:')) return layer === 'backend' || layer === 'adapter';
  if (specifier.startsWith('@earendil-works/pi-')) return layer === 'adapter';
  if (specifier === '/ui.js') return layer === 'frontend';
  if (specifier === '/i18n.js') return layer === 'interface';
  if (!specifier.startsWith('.')) return false;
  const path = join(dirname(file), specifier);
  return path.startsWith(`source/${layer}/`) || (layer === 'backend' && path === 'source/adapter/index.js');
}

function violations(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const layer = file.split('/')[1];
  const errors = [];
  function report(node, message) {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    errors.push(`${file}:${line + 1} ${message}`);
  }
  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isJSDocImportTag(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isImportTypeNode(node)) {
      specifier = node.argument.literal;
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require')) {
      specifier = node.arguments[0];
    }
    if (specifier && (!ts.isStringLiteralLike(specifier) || !allowed(file, specifier.text))) {
      report(node, `禁止依赖 ${specifier.getText(source)}`);
    }
    if (ts.isIdentifier(node)) {
      if (layer === 'interface' && /^(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)$/.test(node.text)) {
        report(node, '网络通信属于前端层');
      }
      if (layer === 'frontend' && /^(document|window|HTMLElement|querySelector(All)?|innerHTML|getElementById)$/.test(node.text)) {
        report(node, 'DOM 操作属于界面层');
      }
    }
    if (layer === 'interface' && (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) &&
        /\b(?:api|models|providers|oauth)\//.test(node.text)) {
      report(node, '界面层只能发送交互意图，不能包含接口路径');
    }
    node.jsDoc?.forEach(visit);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

test('production sources respect the four layer boundaries', () => {
  const files = globSync('source/**/*.{js,ts}', { exclude: ['**/*.test.js'] });
  assert.ok(files.includes('source/interface/components/providers.js'));
  const errors = files.flatMap(file => violations(file, readFileSync(file, 'utf8')));
  assert.equal(errors.length, 0, errors.join('\n'));
});

test('the boundary check rejects route fragments, network calls, DOM access and cross-layer imports', () => {
  for (const [layer, code] of [
    ['interface', `form('models/add')`], ['interface', 'const path = `/api/${action}`'],
    ['interface', 'window.fetch(url)'], ['interface', `import('../frontend/app.js')`],
    ['frontend', 'document.querySelector("main")'], ['backend', `import '@earendil-works/pi-ai'`],
    ['backend', `/** @import { Model } from '@earendil-works/pi-ai' */\nfunction f() {}`],
    ['adapter', `export * from '../backend/server.js'`],
  ]) assert.ok(violations(`source/${layer}/sample.js`, code).length, code);
});
