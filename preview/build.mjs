// node preview/build.mjs → temp/components.html (opens directly, including offline).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import ts from 'typescript';
import { getBuiltinCatalog } from '../source/adapter/index.ts';
import { modelDefaults } from '../source/adapter/provider-config.ts';
import { ModelRuntime } from '@earendil-works/pi-coding-agent';

const file = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const data = (type, source) => 'data:' + type + ';base64,' + Buffer.from(source).toString('base64');
const svg = name => data('image/svg+xml', read(name));
const script = code => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
const ui = 'source/interface/';
// Use the application's read-only built-in catalog. Do not embed local providers or credentials.
const catalog = await getBuiltinCatalog();
// The read-only catalog cannot add models. Infer the same defaults as a clean writable workspace.
const runtime = await ModelRuntime.create({
  modelsPath:null, refreshOnCreate:false, allowModelNetwork:false,
  credentials:{get:async()=>undefined, list:async()=>[]},
});
const directory = catalog.providers.map(({id,name,supports,models}) => ({
  id, name, supports,
  protocol:modelDefaults({providers:{}},id,runtime.getModels(id))?.api,
  models:models.map(({id,name,contextWindow,maxTokens,thinking,levels,image,cost}) =>
    ({id,name,contextWindow,maxTokens,thinking,levels,image,cost})),
}));
await runtime.dispose();
const logos = ui + 'icons/providers/';
const providers = Object.fromEntries(readdirSync(file(logos)).filter(n => n.endsWith('.svg'))
  .map(n => [n.slice(0, -4), svg(logos + n)]));
const diagram = '<!doctype html><meta charset="utf-8"><body>' +
  script(read('vendor/mermaid/dist/mermaid.min.js')) + script(read(ui + 'components/diagram.js'));

// file: pages cannot load sibling ES modules. Embed the same modules and point
// the two import.meta.url asset lookups at embedded copies.
const imports = {};
for (const name of ['i18n/zh-CN.ts', 'i18n/index.ts', 'icons/index.ts', 'components/index.ts',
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
const assets = [
  '<style>' + styles.join('\n') + '</style>',
  '<style id="proposal">' + read('preview/standard.css') + '</style>',
  '<script type="importmap">' + JSON.stringify({ imports }) + '</script>',
  script('window.previewProviders=' + JSON.stringify(directory).replaceAll('<','\\u003c') + ';'),
  script('window.providerImages=' + JSON.stringify(providers) + ';window.diagramPage=' + JSON.stringify(diagram).replaceAll('<', '\\u003c') + ';'),
  script(read('node_modules/marked/lib/marked.umd.js')),
  script(read('vendor/marked-footnote/dist/index.umd.js')),
  script(read('vendor/katex/dist/katex.min.js')),
  script('window.hljs=' + commonJS('core') + ';hljs.registerLanguage("javascript",' + commonJS('languages/javascript') + ');'),
].join('\n');
// The gallery and the embedded components share a document. A layout class
// such as .split must never turn an action bar into a two-column grid.
const gallery = read('preview/gallery.html');
function classNames(stylesheet) {
  const selectors = stylesheet.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g) || [];
  return new Set([...selectors.join(' ').matchAll(/\.([a-zA-Z_][\w-]*)/g)].map(match => match[1]));
}
const layout = classNames(gallery.split('<style>')[1].split('</style>')[0]);
const components = classNames(css(ui + 'components/components.css') + css(ui + 'icons/icons.css'));
for (const name of layout) {
  if (components.has(name)) throw new Error('展示页与公共组件样式重名 .' + name);
}
const html = gallery.replaceAll('sense.svg', svg('sense.svg'))
  .replace('<!-- assets -->', () => assets)
  .replace('// Insert design guide', () => read('preview/guide.js'))
  .replace('// Insert provider preview', () => read('preview/providers.js')
    .replace('// Insert connection preview', () => read('preview/connection.js')));
mkdirSync(file('temp'), { recursive: true });
writeFileSync(file('temp/components.html'), html);
