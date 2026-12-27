// Embedded in gallery.html. Measurements come from the rendered specimens.
const mobile = () => document.documentElement.hasAttribute('data-mobile');
const controlHeight = () => mobile() ? 44 : 32;
const measurements = [];
const measure = () => measurements.forEach(update => update());
const subhead = text => el('h3','t-heading rule-title',text);
const mono = text => el('span','measure',text);
const cell = value => typeof value === 'string' ? el('span','',value) : value;
const record = (style,...cells) => box('spec-row ' + style,...cells.map(cell));
const sheet = (style,...headers) => box('sheet',record(style + ' head t-label',...headers));
const px = n => Number(n.toFixed(1));
function metric(read) {
  const result = mono('');
  measurements.push(() => { result.textContent = read(result); });
  return result;
}

function simulate(btn) {
  if (btn.querySelector('.ui-icon')) btn.dataset.leading = '';
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    btn.setLoading(true);
    btn.setAttribute('aria-busy','true');
    setTimeout(() => {
      btn.setLoading(false);
      btn.removeAttribute('aria-busy');
      measure();
    },1600);
  });
  return btn;
}

function settingsPanel(title, rows, actions) {
  const panel = ui.createFormSection(title);
  panel.classList.add('settings-panel');
  panel.append(...rows);
  if (actions) panel.append(ui.createActionBar({...actions,wrap:true}));
  return panel;
}

const levelNames = {
  off:i18n.chat.close, minimal:i18n.settings.minimal, low:i18n.chat.low, medium:i18n.chat.medium,
  high:i18n.chat.high, xhigh:i18n.chat.extraHigh, max:i18n.settings.maximum,
};
function levelOptions(model) {
  return model.thinking ? model.levels.map(value=>({value,label:levelNames[value] ?? value})) : [];
}
const capabilityTypes = {
  text:['fileText','文本',i18n.models.textInput],
  image:['image','图片',i18n.models.imageInput],
  reasoning:['brain','思考',i18n.models.reasoning],
  classifier:['layers','分类','分类器'],
};
function capabilityIcon(key,reserved=false) {
  const [glyph,label,hint] = capabilityTypes[key];
  const root = box('capability',ui.iconEl(glyph),el('span','t-value',label + (reserved ? '（预留）' : '')));
  root.title = hint;
  return root;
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

// Keep the action outside the wrapping content.
function providerEntry(options) {
  const entry = ui.createProviderEntry(options);
  const [identity,status] = entry.children;
  entry.prepend(box('provider-content',identity,status));
  return entry;
}

// Only surface actual regressions. Recheck after filtering and responsive changes.
function watchLayout(root, inspect) {
  const warning = el('p','layout-warning');
  warning.setAttribute('role','status');
  function update() {
    const issue = inspect(root);
    if (!issue) { warning.remove(); return; }
    warning.textContent = '布局偏差 · ' + issue;
    if (!warning.isConnected) root.after(warning);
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
    if (rows.length && Math.abs(rect(rows[0]).top - rect(label).bottom - 8) >= 1) return '列表标题到首项应为 8 px';
    if (rows.some((item,j) => j && Math.abs(rect(item).top - rect(rows[j-1]).bottom - 4) >= 1)) return '列表行距应为 4 px';
  }
  if (parallel && groups[0].some((a,i) => {
    const b = groups[1][i];
    return b && (!same([rect(a).top,rect(b).top]) || !same([rect(a).bottom,rect(b).bottom]));
  })) return '并排列表的对应行上下边界未对齐';
}

function checkHelp(root) {
  if (root.closest('details') || root.querySelector('details,[aria-expanded]') ||
      !root.lastElementChild?.getClientRects().length) return '简短说明应直接可见';
}

function checkProviders(root) {
  for (const entry of root.querySelectorAll('.ui-provider-entry')) {
    const content = entry.querySelector('.provider-content');
    const names = content.querySelector('.ui-provider-name');
    const status = content.querySelector('.ui-provider-status');
    const check = status.querySelector('.ui-icon');
    if (check && !onLine([check,check.parentElement])) return '连接图标与文字未居中';
    for (const group of [names,status]) {
      const parts = [...group.children];
      const needed = parts.reduce((sum,part) => sum + rect(part).width,0) +
        (parts.length - 1) * parseFloat(getComputedStyle(group).columnGap);
      const available = rect(content).width - (group === names ? 72 : 16);
      if (needed <= available && !onLine(parts)) return '名称与型号、连接状态与数量应各自同行';
    }
    const identity = content.firstElementChild;
    if (rect(identity).width + rect(status).width + 12 <= rect(content).width &&
        !onLine([identity,status])) return '服务商信息有足够空间时应同行';
    if (entry.scrollWidth > entry.clientWidth || rect(content).right > rect(entry.lastElementChild).left)
      return '服务商信息超出可用空间';
  }
}

// Insert provider preview

section('guide','控件对照','layers');
const board = sheet('control','用途','实际组件','实测宽 × 高');
function specimen(name,node,target = node,fill = false) {
  const size = metric(output => {
    const rect = target.getBoundingClientRect();
    output.classList.toggle('delta', Math.abs(rect.height - controlHeight()) > .5);
    return px(rect.width) + ' × ' + px(rect.height) + ' px';
  });
  board.append(record('control', name,box('demo-slot' + (fill ? ' fill' : ''),node),size));
}
const save = simulate(button('保存',{variant:'primary'}));
const saveBusy = button('保存',{variant:'primary',loading:true});
const login = simulate(ui.createAccessSubmit('登录'));
const password = ui.createAccessPasswordInput({placeholder:'输入站点密码'});
const regularInput = input('输入显示名称','林予');
const selectDemo = ui.createSelect({label:'主题模式',value:'浅色',options:themes}).root;
const segmented = ui.createSegmented({label:'主题模式',value:'浅色',options:options(['浅色','深色'])}).root;
specimen('保存',save);
specimen('保存中',saveBusy);
specimen('登录',login);
specimen('登录密码',password.root,password.input);
specimen('普通输入',regularInput);
specimen('下拉选择',selectDemo,selectDemo,true);
specimen('分段选择',segmented,segmented,true);
const deltaLabel = mono('');
const test = simulate(button('保存更改',{variant:'primary',icon:'check'}));
const testBusy = button('保存更改',{variant:'primary',icon:'check',loading:true});
testBusy.dataset.leading = '';
const compare = box('sheet example',
  line(el('span','t-label','纯文字按钮'),line(simulate(button('保存',{variant:'primary'})),button('保存',{variant:'primary',loading:true})),deltaLabel),
  line(el('span','t-label','带图标按钮'),line(test,testBusy),metric(node => widthDelta(node,test,testBusy))));
function widthDelta(output,a,b) {
  const delta = px(b.getBoundingClientRect().width - a.getBoundingClientRect().width);
  output.classList.toggle('delta',Math.abs(delta) > .5);
  return '宽度变化  ' + (delta > 0 ? '+' : '') + delta + ' px';
}
measurements.push(() => {
  const [a,b] = compare.querySelectorAll('button');
  deltaLabel.textContent = widthDelta(deltaLabel,a,b);
});
chapter.append(board,subhead('加载时保持原位'),compare);

section('type','文字层级','fileCode');
const typeSheet = sheet('font','用途','实际效果','字号 / 行高 · px','字重与颜色');
for (const [label,name,example] of [
  ['页面标题','title','账户与常规'],['面板标题','heading','对话设置'],['分区标题','section','界面与阅读'],
  ['字段名','label','上下文'],['参数值','value','1M'],['正文','body','显示思考过程'],
  ['操作文字','button','保存更改'],['次要说明','caption','仅影响新对话'],
  ['列表分组','group','最近对话'],['菜单分组','menu-group','可用模型'],['时间与元信息','meta','今天 10:24'],['代码','code','const n = 128;'],
]) {
  const node = name === 'button' ? button(example,{onClick:demo}) :
    name === 'code' ? el('code','',example) : el('span','t-' + name,example);
  const read = () => getComputedStyle(node);
  typeSheet.append(record('font', label,line(node),metric(() =>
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
section('color','颜色与对比度','palette');
const palette = sheet('color','用途','前景','背景','实测对比度');
function swatch(key) {
  const chip = el('span','ink');
  chip.style.backgroundColor = 'var(--' + key + ')';
  chip.title = '--' + key;
  return line(chip,metric(() => colorValue(key)));
}
for (const [label,fg,bg,limit = 4.5] of [
  ['标题','fg-heading','bg'],['正文','fg','bg'],['说明','fg-secondary','bg-panel'],
  ['辅助文字','fg-muted','bg'],['主按钮','ink-btn-fg','ink-btn'],['主按钮悬停','ink-btn-fg','ink-btn-hover'],
  ['登录','access-action-fg','access-blue'],['危险操作','fg-on-accent','danger'],
  ['错误提示','danger-fg','bg-panel'],['成功图标','success','bg-panel',3],['焦点环','focus-color','bg-panel',3],
]) {
  palette.append(record('color',label,swatch(fg),swatch(bg),metric(node => {
    const values = [fg,bg].map(k => luminance(colorValue(k)));
    const ratio = (Math.max(...values)+.05)/(Math.min(...values)+.05);
    node.classList.toggle('delta', ratio < limit);
    return ratio.toFixed(2) + '∶1' + (ratio < limit ? '  偏低' : '');
  })));
}
chapter.append(palette);

section('space','留白与尺寸','expand');
const gaps = sheet('space-row','间距','图示','规范用途');
for (const [n,label] of [[4,'字段名与说明、控件与错误提示、相邻菜单项'],[8,'图标与文字、同组按钮、设置行上下内边距'],
  [12,'输入框和按钮左右内边距、相邻表单字段'],[16,'正文与操作区、移动端面板内边距'],
  [24,'相邻分区、桌面面板内边距'],[32,'独立章节的上下留白']]) {
  const bar = el('div','space-bar');
  bar.style.width = 'var(--sp-' + n/4 + ')';
  gaps.append(record('space-row',mono(n+' px'),bar,label));
}
chapter.append(gaps,subhead('按内容选宽度'));
const sizes = box('sizes');
for (const [name,width,kind,value,mode] of [
  ['重试次数',96,'brief','3','numeric'],['上下文窗口',136,'short','1280000','numeric'],
  ['计费单价',136,'short','0.00125','decimal'],['显示名称',280,'regular','林予','text'],
  ['接口地址',568,'long','https://api.example.com/v1','url'],
]) {
  const field = input(name,value);
  field.inputMode = mode;
  if (kind === 'brief') field.maxLength = 6;
  const readout = metric(() => '目标 ' + width + ' px  ·  实测 ' + px(field.getBoundingClientRect().width) + ' px');
  sizes.append(box('',el('span','t-label',name),box('field-sample',box('stretch ' + kind,field),readout)));
}
chapter.append(sizes);
