// Layout accepts only named slots, simple structural selectors and responsive groups.
const properties = new Set(`--mast display position top z-index scroll-padding-top width min-width max-width
  height min-height max-height overflow margin margin-inline margin-top margin-bottom padding padding-block
  padding-inline padding-bottom align-items align-self align-content justify-self justify-content justify-items
  gap flex flex-wrap flex-direction grid-template-columns grid-auto-rows container`.split(/\s+/));

function checkSelector(selector, reserved) {
  if (selector === 'html') return;
  const slots = selector.replace(/:(first-child|empty)\b/g, '').replace(/:not\((\.[\w-]+)\)/g, '$1');
  for (const slot of slots.split(/\s*[>+]\s*|\s+/)) {
    if (!/^(?:[.#][\w-]+)+$/.test(slot)) throw new Error('Layout selectors must target page containers: ' + selector);
    for (const [name] of slot.matchAll(/[.#][\w-]+/g)) {
      if (/^[.#](ui|pv|t)-/.test(name) || reserved.has(name)) throw new Error('Layout rules cannot override shared components: ' + name);
    }
  }
}

export function checkBoundaries(page, layout, components) {
  if (/<style\b|\bstyle\s*=|\.style\b|setAttribute\(\s*['"]style['"]|<link[^>]+stylesheet/i.test(page)) {
    throw new Error('Inline page styles are not allowed');
  }
  const sizes = components.replace(/\/\*[\s\S]*?\*\//g, '').match(/--icon-size\s*:/g);
  if (sizes && sizes.length > 1) throw new Error('Components cannot override the global icon size');
  const selectors = components.split('{').slice(0,-1).map(block => block.slice(block.lastIndexOf('}') + 1));
  const reserved = new Set(selectors.join(' ').match(/[.#][a-zA-Z_][\w-]*/g));
  const css = layout.replace(/\/\*[\s\S]*?\*\//g, '');
  let inRule = false, groups = 0;
  for (const [,raw, end] of css.matchAll(/([^{}]*)([{}])/g)) {
    const text = raw.trim();
    if (end === '{') {
      if (inRule) throw new Error('Nested layout selectors are not allowed');
      if (/^@(media|container)\s+[^;]+$/.test(text)) { groups++; continue; }
      for (const selector of text.split(/\s*,\s*/)) checkSelector(selector, reserved);
      inRule = true;
    } else if (inRule) {
      for (const declaration of text.split(';')) {
        if (!declaration.trim()) continue;
        const key = declaration.split(':')[0].trim();
        if (!properties.has(key)) throw new Error('Layout rules cannot set visual properties: ' + key);
      }
      inRule = false;
    } else if (text || --groups < 0) throw new Error('Unbalanced layout group');
  }
  if (inRule || groups || css.slice(css.lastIndexOf('}') + 1).trim()) throw new Error('Incomplete layout rule');
}
