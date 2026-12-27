// Embedded in gallery.html. Measurements come from the rendered specimens.
const mobile = () => document.documentElement.hasAttribute('data-mobile');
const controlHeight = () => mobile() ? 44 : 32;
const measurements = [];
const measure = () => measurements.forEach(update => update());
const subhead = text => el('h3','t-heading rule-title',text);
const mono = text => el('span','pv-measure',text);
const cell = value => typeof value === 'string' ? el('span','',value) : value;
const record = (style,...cells) => box('pv-spec-row ' + style,...cells.map(cell));
const sheet = (style,...headers) => box('pv-sheet',record(style + ' head t-label',...headers));
const px = n => Number(n.toFixed(1));
function metric(read) {
  const result = mono('');
  measurements.push(() => { result.textContent = read(result); });
  return result;
}

function simulate(btn) {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    btn.setLoading(true);
    setTimeout(() => {
      btn.setLoading(false);
      measure();
    },1600);
  });
  return btn;
}

const levelNames = {
  off:i18n.chat.close, minimal:i18n.settings.minimal, low:i18n.chat.low, medium:i18n.chat.medium,
  high:i18n.chat.high, xhigh:i18n.chat.extraHigh, max:i18n.settings.maximum,
};
function levelOptions(model) {
  return model.thinking ? model.levels.map(value=>({value,label:levelNames[value] ?? value})) : [];
}
const capabilityTypes = {
  text:['fileText',i18n.settings.text,i18n.models.textInput],
  image:['image',i18n.settings.image,i18n.models.imageInput],
  reasoning:['brain',i18n.settings.thinking,i18n.models.reasoning],
  classifier:['layers',guideText.classification,guideText.classifier],
};
function capabilityIcon(key) {
  const [glyph,label,hint] = capabilityTypes[key];
  return iconText(glyph,label,hint);
}
function capabilitiesFor(model) {
  const keys = ['text'];
  if (model.image) keys.push('image');
  if (model.thinking) keys.push('reasoning');
  return keys;
}
const rect = node => node.getBoundingClientRect();
const same = values => Math.max(...values) - Math.min(...values) < 1;
const midY = node => rect(node).top + rect(node).height / 2;
const onLine = nodes => same(nodes.map(midY));

// Only surface actual regressions. Recheck after filtering and responsive changes.
function watchLayout(root, inspect) {
  let lastIssue;
  function update() {
    const issue = inspect(root);
    if (issue && issue !== lastIssue) console.warn(issue, root);
    lastIssue = issue;
  }
  measurements.push(update);
  new ResizeObserver(update).observe(root);
  new MutationObserver(update).observe(root,{childList:true,subtree:true});
}

function checkLists(root) {
  const [left,right] = root.children;
  const parallel = rect(right).left > rect(left).left + 1;
  const groups = [...root.children].map(column => [...column.lastElementChild.children]);
  for (const [i,rows] of groups.entries()) {
    const label = root.children[i].firstElementChild;
    if (rows.length && Math.abs(rect(rows[0]).top - rect(label).bottom - 8) >= 1) return 'Expected an 8 px gap below the list heading';
    if (rows.some((item,j) => j && Math.abs(rect(item).top - rect(rows[j-1]).bottom - 4) >= 1)) return 'Expected a 4 px gap between rows';
  }
  if (parallel && groups[0].some((a,i) => {
    const b = groups[1][i];
    return b && (!same([rect(a).top,rect(b).top]) || !same([rect(a).bottom,rect(b).bottom]));
  })) return 'Parallel list rows do not align';
}

function checkProviders(root) {
  for (const entry of root.querySelectorAll('.ui-provider-entry')) {
    const content = entry.querySelector('.pv-entry-content');
    const names = content.querySelector('.ui-provider-name');
    const status = content.querySelector('.ui-provider-status');
    const check = status.querySelector('.ui-icon');
    if (check && !onLine([check,check.parentElement])) return 'Connection icon and label are misaligned';
    for (const group of [names,status]) {
      const parts = [...group.children];
      const needed = parts.reduce((sum,part) => sum + rect(part).width,0) +
        (parts.length - 1) * parseFloat(getComputedStyle(group).columnGap);
      const available = rect(content).width - (group === names ? 72 : 16);
      if (needed <= available && !onLine(parts)) return 'Unexpected wrapping within a provider group';
    }
    const identity = content.firstElementChild;
    if (rect(identity).width + rect(status).width + 12 <= rect(content).width &&
        !onLine([identity,status])) return 'Provider groups wrap despite sufficient space';
    if (entry.scrollWidth > entry.clientWidth || rect(content).right > rect(entry.lastElementChild).left)
      return 'Provider details overflow their container';
  }
}

// Insert provider preview

section('guide',guideText.sizes,'layers');
const board = sheet('control',guideText.usage,guideText.control,guideText.dimensions);
function specimen(name,node,target = node,fill = false) {
  const size = metric(output => {
    const rect = target.getBoundingClientRect();
    output.classList.toggle('pv-delta', Math.abs(rect.height - controlHeight()) > .5);
    return guideText.size(px(rect.width), px(rect.height));
  });
  board.append(record('control', name,box('demo-slot' + (fill ? ' fill' : ''),node),size));
}
const save = simulate(button(i18n.prompts.save,{variant:'primary'}));
const saveBusy = button(i18n.prompts.save,{variant:'primary',loading:true});
const login = simulate(accessSubmit(i18n.access.login));
const password = ui.createAccessPasswordInput();
const regularInput = input(i18n.settings.displayName,galleryText.displayName);
const selectDemo = ui.createSelect({label:i18n.settings.theme,value:'light',options:themes}).root;
const segmented = ui.createSegmented({label:i18n.settings.theme,value:'light',options:themes.slice(1)}).root;
specimen(guideText.primary,save);
specimen(guideText.saving,saveBusy);
specimen(galleryText.loginButton,login);
password.input.ariaLabel = i18n.access.password;
specimen(i18n.access.password,password.root,password.input);
specimen(guideText.input,regularInput);
specimen(galleryText.select,selectDemo,selectDemo,true);
specimen(galleryText.segmented,segmented,segmented,true);
const deltaLabel = mono('');
const test = simulate(button(guideText.saveChanges,{variant:'primary',icon:'check'}));
const testBusy = button(guideText.saveChanges,{variant:'primary',icon:'check',loading:true});
const compare = box('pv-sheet pv-example',
  box('pv-inline',el('span','t-label',guideText.textButton),box('pv-inline',simulate(button(i18n.prompts.save,{variant:'primary'})),button(i18n.prompts.save,{variant:'primary',loading:true})),deltaLabel),
  box('pv-inline',el('span','t-label',guideText.iconButton),box('pv-inline',test,testBusy),metric(node => widthDelta(node,test,testBusy))));
function widthDelta(output,a,b) {
  const delta = px(b.getBoundingClientRect().width - a.getBoundingClientRect().width);
  output.classList.toggle('pv-delta',Math.abs(delta) > .5);
  return guideText.widthChange(delta);
}
measurements.push(() => {
  const [a,b] = compare.querySelectorAll('button');
  deltaLabel.textContent = widthDelta(deltaLabel,a,b);
});
chapter.append(board,subhead(guideText.loadingSize),compare);

section('type',guideText.typography,'fileCode');
const typeSheet = sheet('font',guideText.usage,guideText.text,guideText.fontSize,guideText.fontWeight);
for (const [label,name,example] of [
  [guideText.pageTitle,'title',i18n.settings.general],[guideText.panelTitle,'heading',i18n.chat.settings],[guideText.sectionTitle,'section',i18n.settings.reading],
  [guideText.fieldName,'label',catalogText.context],[guideText.fieldValue,'value','1M'],[guideText.body,'body',i18n.settings.showThinking],
  [guideText.action,'button',guideText.saveChanges],[guideText.secondary,'caption',guideText.newOnly],
  [guideText.listGroup,'group',i18n.search.recent],[guideText.menuGroup,'menu-group',i18n.providers.chatModels],[guideText.metadata,'meta',guideText.time],[guideText.code,'code','const n = 128;'],
]) {
  const node = name === 'button' ? button(example,{onClick:demo}) :
    name === 'code' ? el('code','',example) : el('span','t-' + name,example);
  const read = () => getComputedStyle(node);
  typeSheet.append(record('font', label,box('pv-inline',node),metric(() =>
    px(parseFloat(read().fontSize)) + ' / ' + px(parseFloat(read().lineHeight))),
    metric(() => read().fontWeight + '  ' + hex(read().color))));
}
chapter.append(typeSheet);

function hex(rgb) {
  return '#' + rgb.match(/[\d.]+/g).slice(0,3).map(n => Number(n).toString(16).padStart(2,'0')).join('').toUpperCase();
}
function luminance(color) {
  return color.slice(1).match(/../g).reduce((sum,c,i) => {
    const n = parseInt(c,16)/255;
    const linear = n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
    return sum + linear * [.2126,.7152,.0722][i];
  },0);
}
function colorValue(key) {
  return getComputedStyle(document.documentElement).getPropertyValue('--' + key).trim().toUpperCase();
}
section('color',guideText.colors,'palette');
const palette = sheet('color',guideText.usage,guideText.foreground,guideText.background,guideText.contrast);
function swatch(key) {
  return box('pv-inline',colorChip(key),metric(() => colorValue(key)));
}
for (const [label,fg,bg,limit = 4.5] of [
  [guideText.title,'fg-heading','bg'],[guideText.body,'fg','bg'],[guideText.caption,'fg-secondary','bg-panel'],
  [guideText.helper,'fg-muted','bg'],[guideText.primary,'ink-btn-fg','ink-btn'],[guideText.primaryHover,'ink-btn-fg','ink-btn-hover'],
  [i18n.access.login,'access-action-fg','access-blue'],[guideText.destructive,'fg-on-accent','danger'],
  [galleryText.errorMessage,'danger-fg','bg-panel'],[guideText.success,'success','bg-panel',3],[guideText.focus,'focus-color','bg-panel',3],
]) {
  palette.append(record('color',label,swatch(fg),swatch(bg),metric(node => {
    const values = [fg,bg].map(k => luminance(colorValue(k)));
    const ratio = (Math.max(...values)+.05)/(Math.min(...values)+.05);
    node.classList.toggle('pv-delta', ratio < limit);
    return guideText.ratio(ratio, limit);
  })));
}
chapter.append(palette);

section('space',guideText.spacing,'expand');
const gaps = sheet('space-row',guideText.gap,guideText.diagram,guideText.usage);
for (const [n,label] of [[4,guideText.adjacent],[8,guideText.inline],
  [12,guideText.controlPadding],[16,guideText.actionArea],
  [24,guideText.sections],[32,guideText.chapters]]) {
  const bar = spaceBar(n/4);
  gaps.append(record('space-row',mono(n+' px'),bar,label));
}
chapter.append(gaps,subhead(guideText.fieldWidth));
const sizes = box('sizes');
for (const [name,kind,value,mode] of [
  [guideText.retries,'brief','3','numeric'],[i18n.models.contextWindow,'short','1280000','numeric'],
  [catalogText.price,'short','0.00125','decimal'],[i18n.settings.displayName,'regular',galleryText.displayName,'text'],
  [i18n.custom.endpoint,'long','https://api.openai.com/v1','url'],
]) {
  const field = input(name,value);
  field.inputMode = mode;
  if (kind === 'brief') field.maxLength = 6;
  const readout = metric(() => px(field.getBoundingClientRect().width) + ' px');
  sizes.append(box('size-row',el('span','t-label pv-field-name',name),box('field-sample',box('stretch ' + kind,field),readout)));
}
chapter.append(sizes);
