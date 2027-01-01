import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';
import test from 'node:test';
import ts from 'typescript';

const layers = new Set(['interface', 'frontend', 'backend', 'adapter']);
const entries = { frontend: 'source/interface/index.ts', backend: 'source/adapter/index.ts' };
const uiLayers = ['atoms', 'molecules', 'organisms'];
const network = /^(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)$/;
const dom = /^(document|window|HTMLElement|Element|HTML\w+Element|querySelector(All)?|innerHTML|outerHTML|getElementById|createElement|createTextNode|replaceChildren|classList)$/;

function allowed(file, layer, specifier) {
  if (specifier === 'typescript' || specifier === 'vite') return file === 'source/backend/assets.ts';
  if (layer === 'interface') {
    if (['react', 'react-dom', 'react-dom/client'].includes(specifier)) return true;
    if (specifier.startsWith('@base-ui/react/')) return /^source\/interface\/(atoms|molecules)\//.test(file);
  }
  if (specifier.startsWith('node:')) return layer === 'backend' || layer === 'adapter';
  if (specifier.startsWith('@earendil-works/pi-')) return layer === 'adapter';
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return false;
  const path = join(dirname(file), specifier);
  if (layer === 'interface' && path.startsWith('source/interface/')) {
    const from = uiLayers.indexOf(file.split('/')[2]);
    const to = uiLayers.indexOf(path.split('/')[2]);
    if (from !== -1 && (to > from || path === 'source/interface/ui.ts' || /^source\/interface\/(screens|features)\//.test(path))) return false;
  }
  return path.startsWith(`source/${layer}/`) || path === entries[layer];
}

function violations(file, text) {
  const layer = file.split('/')[1];
  if (!layers.has(layer)) return [file];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const errors = [];
  function report(node) {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    errors.push(`${file}:${line + 1} ${node.getText(source)}`);
  }
  function visit(node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) report(node);
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isJSDocImportTag(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isImportTypeNode(node)) {
      specifier = node.argument.literal ?? node.argument;
    } else if (ts.isExternalModuleReference(node)) {
      specifier = node.expression;
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(source) === 'require')) {
      specifier = node.arguments[0] ?? node;
    }
    if (specifier && (!ts.isStringLiteralLike(specifier) || !allowed(file, layer, specifier.text))) report(node);
    if (ts.isIdentifier(node) || (ts.isStringLiteralLike(node) && ts.isElementAccessExpression(node.parent))) {
      if (layer === 'interface' && network.test(node.text)) report(node);
      if (layer === 'frontend' && dom.test(node.text)) report(node);
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const logo = file === 'source/interface/icons/providers.ts' &&
        (node.text === './providers/*.svg' || (ts.isTemplateHead(node) && node.text === './providers/'));
      if (layer === 'interface' && !logo && /\b(?:api|models|(?<!icons\/)providers|oauth)\//.test(node.text)) report(node);
      if (layer !== 'adapter' && node.text.includes('@earendil-works/pi-')) report(node);
    }
    node.jsDoc?.forEach(visit);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

test('production modules use only the four layers and their public entries', () => {
  const files = globSync('source/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}', { exclude: ['**/*.test.js'] });
  for (const entry of Object.values(entries)) assert.ok(files.includes(entry));
  assert.ok(files.includes('source/interface/app.tsx'));
  const errors = files.flatMap(file => violations(file, readFileSync(file, 'utf8')));
  assert.equal(errors.length, 0, errors.join('\n'));
});

test('reject cross-layer dependencies, hidden imports, network calls and DOM access', () => {
  for (const [layer, code] of [
    ['interface', `form('models/add')`], ['interface', 'const path = `/api/${action}`'],
    ['interface', 'window.fetch(url)'], ['interface', `navigator['sendBeacon'](url)`],
    ['interface', `import('../frontend/app.js')`], ['interface', `import('node:fs')`],
    ['frontend', 'document.querySelector("main")'], ['frontend', `import '../interface/app.js'`],
    ['frontend', `import type { Chat } from '../adapter/index.js'`], ['frontend', 'import(path)'],
    ['backend', `import '@earendil-works/pi-ai'`], ['backend', `require('../adapter/pi.js')`],
    ['backend', `type Model = import('../adapter/runtime.js').Model`],
    ['backend', `/** @import { Model } from '@earendil-works/pi-ai' */\nfunction f() {}`],
    ['adapter', `export * from '../backend/server.ts'`],
    ['backend', `import ts from 'typescript'`], ['frontend', 'type Result = any'],
  ]) assert.ok(violations(`source/${layer}/sample.ts`, code).length, code);
});

test('component dependencies point toward primitives, never screens or the public barrel', () => {
  for (const [layer, path] of [['atoms', '../molecules/menu.tsx'], ['molecules', '../organisms/model-list.tsx'],
    ['organisms', '../screens/chat.tsx'], ['organisms', '../features/settings.ts'],
    ['atoms', '../ui.ts'], ['screens', '@base-ui/react/dialog']]) {
    const file = `source/interface/${layer}/example.tsx`;
    assert.ok(violations(file, `import '${path}'`).length, path);
  }
});

test('site controls come from the component library', () => {
  const violations = [];
  const controls = new Set(['a', 'button', 'input', 'textarea', 'select', 'dialog', 'option', 'details', 'summary']);
  for (const file of globSync('source/interface/**/*.{js,ts,tsx}')) {
    if (file.startsWith('source/interface/atoms/')) continue;
    const molecule = file.startsWith('source/interface/molecules/');
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (!molecule && ts.isStringLiteralLike(node) && node.text.startsWith('@base-ui/')) violations.push(file + ': ' + node.text);
      if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
        const tag = node.tagName.getText(source);
        if (controls.has(tag)) violations.push(file + ': <' + tag + '>');
      }
      if (ts.isCallExpression(node) && /(?:^|\.)createElement$/.test(node.expression.getText(source))) {
        const [tag] = node.arguments;
        if (tag && ts.isStringLiteralLike(tag) && controls.has(tag.text)) violations.push(file + ': ' + node.getText(source));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});
