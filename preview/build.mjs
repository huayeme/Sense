// node preview/build.mjs -> temp/components.html (opens directly, including offline).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import ts from 'typescript';
import { checkBoundaries } from './boundaries.mjs';
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/compat';
import { modelDefaults } from '../source/adapter/provider-config.ts';
import { ModelRuntime } from '@earendil-works/pi-coding-agent';

const file = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const data = (type, source) => 'data:' + type + ';base64,' + Buffer.from(source).toString('base64');
const svg = name => data('image/svg+xml', read(name));
const script = code => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
const ui = 'source/interface/';
// Static specimens need only the SDK's built-in data, not the agent CLI or user profile.
const runtime = await ModelRuntime.create({
  modelsPath:null, refreshOnCreate:false, allowModelNetwork:false,
  credentials:{get:async()=>undefined, list:async()=>[]},
});
const directory = runtime.getProviders().map(({id,name,auth}) => {
  const supports = [];
  if (auth?.oauth) supports.push('oauth');
  if (auth?.apiKey?.login) supports.push('apikey');
  const models = runtime.getModels(id);
  return {id, name:name || id, supports, protocol:modelDefaults({providers:{}},id,models)?.api,
    models:models.map(m => ({
      id:m.id, name:m.name || m.id, contextWindow:m.contextWindow, maxTokens:m.maxTokens,
      thinking:!!m.reasoning, levels:getSupportedThinkingLevels(m), image:m.input.includes('image'),
      cost:{input:m.cost.input, output:m.cost.output, cacheRead:m.cost.cacheRead, cacheWrite:m.cost.cacheWrite},
    })),
  };
});
await runtime.dispose();
const logos = ui + 'icons/providers/';
const providers = Object.fromEntries(readdirSync(file(logos)).filter(n => n.endsWith('.svg'))
  .map(n => [n.slice(0, -4), svg(logos + n)]));
const diagram = '<!doctype html><meta charset="utf-8"><body>' +
  script(read('vendor/mermaid/dist/mermaid.min.js')) + script(read(ui + 'components/diagram.js'));

// file: pages cannot load sibling ES modules. Embed the same modules and point
// the two import.meta.url asset lookups at embedded copies.
const imports = { 'sense/preview': data('text/javascript', read('preview/components.js')) };
for (const name of ['i18n/zh-CN.ts', 'i18n/gallery.zh-CN.ts', 'i18n/index.ts', 'icons/index.ts', 'desktop/desktop.ts', 'components/index.ts',
  'components/composer.ts', 'components/session-row.ts', 'components/markdown.ts', 'components/answer.ts']) {
  const { outputText } = ts.transpileModule(read(ui + name), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const code = outputText
    .replace(/from ['"](\.\.?\/[^'"]+)['"]/g, (_, dep) => 'from "sense/' + path.join(path.dirname(name), dep) + '"')
    .replace(/new URL\(`\.\.\/icons\/providers\/.*?\.svg`, import.meta.url\).href/, 'window.providerImages[name]')
    .replace(/frame.src = new URL\(['"]\.\/diagram.html['"], import.meta.url\).href/, 'frame.srcdoc = window.diagramPage');
  imports['sense/' + name] = data('text/javascript', code);
}
imports['marked-cjk-friendly'] = data('text/javascript', read('node_modules/marked-cjk-friendly/dist/index.js'));

function css(name) {
  return read(name).replace(/url\(["']?([^()"']+\.woff2)["']?\)/g, (_, font) =>
    'url(' + data('font/woff2', readFileSync(file(path.join(path.dirname(name), font)))) + ')');
}
const styles = ['styles/fonts.css', 'styles/tokens.css', 'styles/themes.css', 'styles/base.css',
  'icons/icons.css', 'components/components.css', 'components/markdown.css'].map(name => css(ui + name));
styles.splice(-1, 0, css('vendor/katex/dist/katex.min.css'));
const commonJS = name => '(() => { const module = {};\n' + read('node_modules/highlight.js/lib/' + name + '.js') +
  '\nreturn module.exports; })()';
const gallery = read('preview/gallery.html')
  .replace('// Insert settings preview', () => read('preview/settings.js'))
  .replace('// Insert home', () => read('preview/home.js'))
  .replace('// Insert design guide', () => read('preview/guide.js'))
  .replace('// Insert provider preview', () => read('preview/providers.js')
    .replace('// Insert connection preview', () => read('preview/connection.js')));
const shared = read('preview/standard.css');
const layout = read('preview/layout.css');
checkBoundaries(gallery, layout, styles.join('\n') + shared);
const assets = [
  '<style>' + styles.join('\n') + '</style>',
  '<style id="proposal">' + shared + '</style>',
  '<style id="layout">' + layout + '</style>',
  '<script type="importmap">' + JSON.stringify({ imports }) + '</script>',
  script('window.previewProviders=' + JSON.stringify(directory).replaceAll('<','\\u003c') + ';'),
  script('window.providerImages=' + JSON.stringify(providers) + ';window.diagramPage=' + JSON.stringify(diagram).replaceAll('<', '\\u003c') + ';'),
  script(read('node_modules/marked/lib/marked.umd.js')),
  script(read('vendor/marked-footnote/dist/index.umd.js')),
  script(read('vendor/katex/dist/katex.min.js')),
  script('window.hljs=' + commonJS('core') + ';hljs.registerLanguage("javascript",' + commonJS('languages/javascript') + ');'),
].join('\n');
const html = gallery.replaceAll('sense.svg', svg('sense.svg')).replace('<!-- assets -->', () => assets);
mkdirSync(file('temp'), { recursive: true });
writeFileSync(file('temp/components.html'), html);
