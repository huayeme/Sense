const background=box('atlas');
background.id='gallery';
const mast=el('header','mast pv-bar');
const brand=el('a','pv-brand');brand.href='?gallery';
brand.append(Object.assign(el('img'),{src:'sense.svg',alt:'',width:24,height:24}),'Sense',el('span','',screenText.designSystem));
const toc=el('nav','pv-nav');toc.id='toc';
const catalog=el('main');catalog.id='catalog';
const mobileTools=box('');mobileTools.id='mobile-nav';
const size=el('span','viewport-size');
const syncSize=()=>{size.textContent=(innerWidth<=860?screenText.touch:screenText.desktop)+'  ·  '+innerWidth+' × '+innerHeight;};
syncSize();addEventListener('resize',syncSize);
mast.append(box('wrap mast-inner',brand,size,mobileTools));
background.append(mast,box('wrap layout',toc,catalog));
document.body.replaceChildren(background);
document.title=screenText.systemTitle;
toc.ariaLabel = galleryText.contents;
const themes = ['system','light','dark'].map(value=>({value,label:i18n.settings[value]}));
let current='light';
function setTheme(value){
  current=value;
  document.documentElement.dataset.theme=value==='dark'?'dark':'light';
  measure();
}
mobileTools.append(
  icon('menu',{label:galleryText.contents,onClick:event=>ui.openPopoverMenu({
    trigger:event.currentTarget,value:toc.querySelector('[aria-current]')?.hash,
    groups:[{items:[...toc.children].map(a=>({value:a.hash,label:a.textContent}))}],
    onSelect:({value})=>{location.hash=value;},
  })}),
);

let chapter;
function section(id, title, glyph) {
  chapter = el('section', 'chapter pv-section');
  chapter.id = id;
  chapter.append(el('h2', 't-title', title));
  catalog.append(chapter);
  const link = el('a');
  if (['buttons','icons','sources'].includes(id)) link.classList.add('pv-group-start');
  link.href = '#' + id;
  link.append(ui.iconEl(glyph), title);
  toc.append(link);
}
function sample(label, ...items) {
  chapter.append(box('sample', el('div', 't-label pv-field-name', label), items.length === 1 ? items[0] : line(...items)));
}
const demo=()=>toast(screenText.demoOnly);
const copy=()=>ui.createCopyButton(()=>'Sense',{label:galleryText.copy,fallback:()=>toast(screenText.copySense)});
function action(label, variant, extra = {}) {
  if (extra.onClick) return button(label, { variant, ...extra });
  return simulate(button(label, { variant, ...extra }));
}
function settings() { openSettings(); }
const remove = () => confirmAction(i18n.chat.delete,{title:i18n.chat.deleteTitle,description:screenText.demoDelete,onConfirm:()=>toast(screenText.confirmed,'success')});

// Insert design guide

section('buttons', galleryText.buttons, 'command');
const kinds = [undefined, 'primary', 'ghost', 'destructive', 'danger'];
const labels = [i18n.chat.cancel, i18n.prompts.save, i18n.ui.back, galleryText.remove, i18n.chat.delete];
for (const [state, config] of [[galleryText.normal, {}], [galleryText.loading, {loading:true}], [galleryText.disabled, {disabled:true}]]) {
  sample(state,box('variants',...kinds.map((kind,i)=>{
    if(kind==='destructive')return button(labels[i],{variant:kind,...config,onClick:remove});
    return simulate(button(labels[i],{variant:kind,...config}));
  })));
}
sample(galleryText.withIcon, simulate(newChatButton(i18n.chat.create)), action(i18n.providers.addModel, 'primary', {icon:'plus'}),
  action(i18n.history.export, 'ghost', {icon:'download'}), action(i18n.chat.delete, 'destructive', {icon:'trash', onClick:remove}));
sample(galleryText.iconButton, icon('sidebar', {label:galleryText.sidebar, onClick:demo}), icon('search', {label:i18n.settings.search, onClick:search}),
  copy(), icon('edit', {label:i18n.custom.edit, onClick:editor}), icon('settings', {label:galleryText.settings, onClick:settings}),
  icon('moreHorizontal', {label:galleryText.more, onClick:menu}), icon('trash', {label:i18n.chat.delete, variant:'destructive', disabled:true}));
sample(galleryText.loginButton, ...[{}, {loading:true}, {disabled:true}].map(state => {
  const btn = accessSubmit(i18n.access.login);
  btn.setLoading(!!state.loading);
  if (state.disabled) btn.disabled = true;
  return simulate(btn);
}));
sample(galleryText.saveOptions,line(simulate(button(i18n.prompts.save,{variant:'primary'})),simulate(button(galleryText.saveContinue,{variant:'primary'}))));
sample(galleryText.formActions,ui.createActionBar({right:[action(i18n.chat.cancel),simulate(button(i18n.prompts.save,{variant:'primary'}))]}));

section('inputs', galleryText.controls, 'sliders');
sample(galleryText.input, pair(input(i18n.settings.displayName), input(i18n.settings.displayName, 'Sense')));
sample(galleryText.invalid, pair(input(i18n.settings.displayName, 'Sense', true), invalid()));
function invalid() {
  const control = input(i18n.models.id);
  const field = ui.createField(control);
  field.setError(i18n.models.idRequired);
  control.oninput = () => field.setError(control.value.trim() ? '' : i18n.models.idRequired);
  return field.root;
}
sample(galleryText.passwordSearch, pair(ui.createPasswordInput({placeholder:i18n.providers.apiKey}).root, ui.createSearchInput({value:'DeepSeek'}).root));
sample(galleryText.loginForm, pair(...[i18n.access.password,i18n.access.confirm].map(label =>
  ui.createField(ui.createAccessPasswordInput().root, {label, showLabel:true}).root)));
sample(galleryText.textarea, Object.assign(ui.createTextarea(), { placeholder:i18n.prompts.session, ariaLabel:i18n.prompts.session }));
sample(galleryText.readOnly, ui.createCopyableText({label:i18n.workspace.directory, text:'~/Documents/Sense', copyLabel:i18n.workspace.copyDirectory, fallbackMessage:i18n.workspace.copyManually}));
sample(galleryText.toggle, ...[false,true].flatMap(disabled => [false,true].map(checked => ui.createSwitch({label:galleryText.toggle, checked, disabled}).root)));
sample(galleryText.checkbox, ...[galleryText.unchecked,galleryText.checked,galleryText.partial,galleryText.disabled].map((caption, i) => {
  const check = ui.createSelectionCheckbox({label:caption, caption, onChange(){}});
  check.update({checked:i === 1, indeterminate:i === 2, disabled:i === 3});
  return check.root;
}));
sample(galleryText.segmented, pair(...[false,true].map(disabled => ui.createSegmented({ label:i18n.settings.theme, value:'light',
  options:themes.map(item => ({...item, disabled})) }).root)));
const models = preview.directory.map(p=>({label:p.name, providerId:p.id, value:p.id}));
const select = disabled => ui.createSelect({label:i18n.settings.provider, options:models, value:models[0].value, disabled}).root;
sample(galleryText.select, pair(select(false), select(true)));
sample(galleryText.keyValue, ui.createKeyValueRow(input(i18n.providers.headerName,'X-Title'), input(i18n.providers.headerValue,'Sense'), icon('trash', {label:galleryText.remove,variant:'destructive',onClick:demo})));
sample(galleryText.inlineForm, ui.createSectionForm(input(i18n.workspace.path), [action(i18n.chat.favorite, undefined, {icon:'star'}), button(i18n.workspace.switch, {type:'submit',variant:'primary'})], demo));

section('lists', galleryText.navigation, 'sidebar');
const profile = {displayName:galleryText.displayName};
const avatar = () => ui.createAvatar(profile).root;
sample(i18n.settings.avatar, avatar(), ui.createAvatar({displayName:'Sense'}).root, ui.createAvatar({...profile, avatar:'sense.svg'}).root);
sample(galleryText.sidebarTitle, ui.createTopbar([el('span','t-heading','Sense')], [icon('sidebar',{label:i18n.chat.collapseSidebar,onClick:demo})], 'sidebar'));
sample(galleryText.chatTitle, ui.createTopbar([icon('sidebar',{label:i18n.chat.expandSidebar,onClick:demo}), el('span','t-heading',i18n.chat.newTitle)],
  [icon('search',{label:i18n.settings.search,onClick:search})], 'chat'));
const sessions = ui.createGroup();
sessions.classList.add('pv-sessions');
const titles = [galleryText.layoutTitle,galleryText.dimensionsTitle,galleryText.lightingTitle,galleryText.inventoryTitle];
let active = 0;
const rows = titles.map((name, i) => {
  const item = createSessionRow({mode:'sidebar', mobile:document.documentElement.hasAttribute('data-mobile'), onOpen() { active = i; syncSessions(); },
    onRename(text) { return titles[i] = text.trim() || titles[i]; },
    onMenu(trigger) { menu({currentTarget:trigger}, () => item.rename()); }});
  sessions.append(item.root);
  return item;
});
function syncSessions() {
  rows.forEach((item, i) => item.sync({name:titles[i], meta:[i18n.chat.justNow,galleryText.minutesAgo,i18n.chat.generating,galleryText.yesterday][i],
    active:active === i, unread:i === 1 && active !== i, busyLabel:i === 2 ? i18n.chat.generating : undefined}));
}
syncSessions();
const hits = ui.createGroup(...titles.map((title,i) => ui.createSearchItem({icon:'chat',title,meta:[galleryText.yesterday,galleryText.tuesday,galleryText.monday,galleryText.friday][i],current:i === 0,onClick:search})));
hits.classList.add('pv-sessions');
const lists = box('gallery-columns',stack(el('span','t-label',galleryText.sessions),sessions), stack(el('span','t-label',galleryText.hits),hits));
chapter.append(lists);
watchLayout(lists,checkLists);
const archived = createSessionRow({mode:'open',onOpen:demo});
archived.sync({name:galleryText.archiveTitle,meta:galleryText.yesterday,active:true});
const selectable = createSessionRow({mode:'select'});
selectable.sync({name:galleryText.readingTitle,meta:galleryText.yesterday,active:false});
const check = ui.createSelectionCheckbox({label:galleryText.selectSession,onChange:value => selectable.select(value)});
selectable.root.prepend(check.root);
check.checked = true;
selectable.select(true);
const selections = pair(archived.root,selectable.root);
sample(galleryText.multiSelect,selections);
watchLayout(selections,root => {
  if (check.checked && new Set([...root.children].map(node => getComputedStyle(node).backgroundColor)).size > 1)
    return 'Inconsistent selection backgrounds';
});
sample(galleryText.linkRow,row(galleryText.manageWorkspace,ui.iconEl('chevronRight'),{onClick:settings}));
const favorite = ui.createActionRow(ui.createSearchItem({title:'Sense',detail:'~/Documents/Sense',icon:'folder',onClick:demo}),
  icon('close',{label:i18n.chat.unfavorite,onClick:demo}));
sample(galleryText.favorites,favorite);
watchLayout(favorite,root => {
  const copy = root.querySelector('.ui-search-item-copy');
  if (rect(copy).width >= 180 && !onLine([...copy.children])) return 'Favorite name and path should share a line';
});

section('chat',galleryText.chatAttachments,'chat');
chapter.classList.add('pv-home');
const note = new File([galleryText.roomHeight], galleryText.dimensionsFile, {type:'text/plain'});
const picture = new File([atob('sense.svg'.split(',')[1])], 'Sense.svg', {type:'image/svg+xml'});
const quote = ui.createQuoteBar(galleryText.doorwayQuery, () => quote.setText(''));
sample(galleryText.quote, stack(ui.createQuoteBar(galleryText.doorwaySize).root, quote.root));
sample(galleryText.attachments, ui.createAttachmentBar({files:[picture,note], readOnly:true}).root);
function composer(mode) {
  const dropTarget = box('stretch');
  const attachments = ui.createAttachmentBar({above:true, files:mode === 'ready' ? [picture,note] : []});
  const state = {draft:mode === 'ready' ? galleryText.reviewRequest : '', placeholder:i18n.chat.message,
    archived:false, loading:mode === 'busy', waiting:mode === 'busy', blocked:mode === 'busy',
    running:mode === 'stop', compacting:false, canStop:true};
  const control = editionComposer({dropTarget, attachments, empty:mode === 'empty',
    onDraft(text) { state.draft = text; },
    onSend() { state.running = true; control.update(state); },
    onStop() { state.running = false; control.update(state); },
    onConfigureModel:()=>preview.show(),onUnavailable:toast});
  if (mode==='ready') composerQuote(control,galleryText.doorwayQuery);
  preview.bindComposer(control);
  control.update(state);
  dropTarget.append(control.root);
  return dropTarget;
}
sample(i18n.chat.newTitle, composer('empty'));
sample(galleryText.queued, composer('ready'));
sample(i18n.chat.generating, composer('stop'));
sample(galleryText.loading, composer('busy'));
const editBox = box('stretch');
function edit(text) {
  editBox.replaceChildren(ui.createInlineEditor({label:i18n.chat.editQuestion,text,
    onClose:() => edit(text),onSave:value => edit(value)}).root);
}
edit(galleryText.assemblyQuery);
sample(i18n.chat.editQuestion,editBox);
const older = ui.createPageControl(i18n.history.before,demo);
const newer = ui.createPageControl(i18n.history.after,demo);
newer.setLoading(true);
sample(galleryText.pagination,pair(older.root,newer.root));
sample(galleryText.history,pair(ui.createTimelinePlaceholder(true,demo),ui.createTimelinePlaceholder(false,demo)));

section('answer',galleryText.answer,'fileText');
setupMarkdown(chapter);
const parts = [{role:'thinking',text:galleryText.verification},
  ...['done','running','failed','stopped'].map((status,i) => ({role:'tool',name:['read','search','edit','write'][i],
    args:{file:[galleryText.dimensionsFile,galleryText.inventoryFile,galleryText.installationFile,galleryText.routeFile][i]},status,text:[galleryText.roomHeight,galleryText.searching,galleryText.fileMissing,galleryText.stopped][i]}))];
const appearance = {thinking:true, tools:'expanded'};
const panels=renderAnswer({parts},appearance);
decorateTools(panels,parts);
const tools=box('stack pv-answer',...panels);
sample(galleryText.activity,tools);
watchLayout(tools,root => {
  for (const meta of root.querySelectorAll('.ui-details-meta')) {
    const glyph = meta.firstElementChild;
    // Measure the layout box, independent of the spinner's current rotation.
    if (!meta.ariaLabel || !glyph || glyph.offsetWidth !== 16 || glyph.offsetHeight !== 16 ||
        !onLine([glyph,meta.parentElement])) return 'Invalid tool status icon size, alignment or label';
  }
});
sample(galleryText.streaming, line(...renderAnswer({pending:true,parts:[{role:'assistant',text:galleryText.conclusion}]},appearance)));
const markdown = galleryText.report;
sample(galleryText.markdown, stack(...renderAnswer({parts:[{role:'assistant',text:markdown}]},appearance)));
enhanceMarkdown(chapter);

section('forms',galleryText.forms,'settings');
function preferences() {
  return settingsPanel(i18n.settings.reading, [row(screenText.theme,ui.createSegmented({value:'light',options:themes}).root),
    ui.createSwitchRow(i18n.settings.greeting,{checked:true}).root,
    ui.createSwitchRow(i18n.settings.showThinking,{checked:false}).root]);
}
chapter.append(preferences(),settingsPanel(screenText.tokenBudget,[
  numberSetting(screenText.reserve,16384,1,()=>{}),numberSetting(screenText.recent,20000,1,()=>{})]),
  settingsPanel(i18n.settings.profile,[row(i18n.settings.displayName,input('',galleryText.displayName))]));

section('providers',galleryText.directory,'cpu');
const field = ui.createSearchInput({placeholder:i18n.providers.searchCatalog,onChange:renderProviders});
const directory = ui.createSearchDirectory(i18n.settings.provider,ui.createSearchToolbar(field.root,customProviderButton(catalogText.custom,()=>preview.editProvider())));
function renderProviders() {
  const list = preview.matches(field.input.value);
  directory.results.replaceChildren(...list.slice(0,6).map(({provider:p,hit}) => {
    const open = () => preview.show(p,hit ? field.input.value : '');
    return providerEntry({id:p.id,name:p.name,detail:p.connection ? hit?.name || p.models[0]?.name : undefined,connected:!!p.connection,
      status:preview.status(p),meta:preview.count(p),onOpen:open,
      action:button(p.connection ? i18n.chat.manage : i18n.providers.connect,{onClick:()=>preview.show(p,hit ? field.input.value : '',true)})});
  }));
  if (!list.length) directory.results.append(ui.createEmptyState({title:catalogText.noResults}));
  if (list.length>6) directory.results.append(button(catalogText.showAll(list.length),{variant:'ghost',onClick:()=>openSettings('providers',field.input.value)}));
  body.replaceChildren();
  for (const {provider:p,hit} of list.slice(0,3)) {
    const record = body.insertRow();
    record.insertCell().textContent = p.name;
    record.insertCell().textContent = p.connection ? hit?.name || p.models[0]?.name || i18n.ui.missing : i18n.ui.missing;
    record.insertCell().append(statusBadge(preview.status(p),!!p.connection));
  }
}
chapter.append(directory.root);
watchLayout(directory.results,checkProviders);
chapter.append(box('library-heading',el('h3','t-section',galleryText.connectionStatus)));
const body = tableBody(chapter,[i18n.settings.provider,galleryText.model,galleryText.status]);
preview.subscribe(renderProviders);

section('layers',galleryText.layers,'layers');
function menu(event, rename = demo) {
  ui.openPopoverMenu({trigger:event.currentTarget,groups:[
    {items:[{value:'rename',label:i18n.chat.rename,icon:'edit'},{value:'star',label:i18n.chat.favorite,icon:'star'}]},
    {dividerBefore:true,items:[{value:'delete',label:i18n.chat.deleteChat,icon:'trash',variant:'destructive'}]}],
    onSelect:item => item.value === 'rename' ? rename() : item.value === 'delete' ? remove() : demo()});
}
function search() {
  ui.openGlobalSearchDialog({initialQuery:galleryText.query,placeholder:i18n.chat.search,search(query) {
    return [{label:i18n.chat.conversation,icon:'chat',items:titles.filter(t => t.includes(query)).map(title => ({title,detail:i18n.search.recent}))},
      {label:i18n.search.messages,icon:'fileText',items:[galleryText.dimensionResult,galleryText.installationResult].filter(t => t.includes(query)).map(title => ({title,meta:i18n.search.assistant}))}];
  },onSelect:item => toast(item.title)});
}
const sessionPrompt={text:'',enabled:true};
function editor() {
  const field=Object.assign(ui.createTextarea(),{rows:8,ariaLabel:i18n.prompts.session,
    value:sessionPrompt.text,disabled:!sessionPrompt.enabled});
  const enabled=ui.createSwitch({label:i18n.providers.enabled,checked:sessionPrompt.enabled,onChange:v=>field.disabled=!v});
  const isDirty=()=>field.value!==sessionPrompt.text || enabled.input.checked!==sessionPrompt.enabled;
  ui.openModal({title:i18n.chat.settings,background,canClose:async()=>!isDirty() || discardChanges(i18n.chat.discardTitle),
    render(body,close,cancel) {
      const section=ui.createFormSection(i18n.prompts.session,{actions:enabled.root});
      section.append(field);
      body.append(section);
      ui.setFormActions(body,{secondary:cancel,isDirty,submit:button(i18n.prompts.save,{variant:'primary',onClick(){
        sessionPrompt.text=field.value;
        sessionPrompt.enabled=enabled.input.checked;
        close();
      }})});
    }});
}
const openSettings = createSettingsPreview({background,profile,preview,
  getTheme:()=>current,setTheme});
sample(galleryText.overlay,button(galleryText.menu,{icon:'chevronDown',onClick:menu}),button(i18n.search.global,{icon:'search',onClick:search}),
  button(i18n.chat.settings,{onClick:editor}),button(i18n.chat.systemSettings,{onClick:settings}),button(i18n.chat.deleteChat,{variant:'destructive',onClick:remove}));
sample(galleryText.notifications,...[galleryText.info,galleryText.success,galleryText.error].map((label,i) => button(label,{onClick:() =>
  toast([catalogText.connectionCount(preview.directory.filter(p=>p.connection).length),galleryText.promptSaved,galleryText.unavailable][i],['info','success','error'][i])})));
sample(galleryText.status,ui.createSpinner(galleryText.loading),ui.createStatus(i18n.chat.loading),errorStatus(galleryText.disconnected),
  ...['','muted','accent','danger'].map(dot));
const retry=button(i18n.chat.retry,{onClick(){
  retry.setLoading(true);
  setTimeout(()=>{
    retry.setLoading(false);
    toast(screenText.restored,'success');
  },800);
}});
sample(galleryText.errorMessage,errorBar(galleryText.unavailable,retry));
sample(galleryText.empty,pair(ui.createEmptyState({title:i18n.history.empty}),ui.createEmptyState({icon:'plug',title:i18n.workspace.empty})));

function library(id, title, glyph, groups, draw) {
  section(id, title, glyph);
  const entries = [];
  const count = caption('');
  const filter = ui.createSearchInput({placeholder:galleryText.searchIcons,label:title,onChange:refresh});
  const empty = ui.createEmptyState({title:galleryText.noIcons});
  chapter.append(box('pair',filter.root,line(count)));
  if (id === 'icons') {
    chapter.append(box('capability-key',...Object.keys(capabilityTypes).map(capabilityIcon)));
    measurements.push(() => {
      const glyphs = [...background.querySelectorAll('svg.ui-glyph:not(.ui-provider-icon > svg)')]
        .filter(node => node.getClientRects().length);
      const baseSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const invalid = glyphs.filter(node => {
        const {width,height} = node.getBoundingClientRect();
        return Math.abs(width - baseSize) > .5 || Math.abs(height - baseSize) > .5;
      });
      if (invalid.length) console.warn('Unexpected icon size',invalid);
    });
    new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) measure();
    }).observe(filter.root);
  }
  for (const {label,icons} of groups) {
    const grid = box('pv-tiles');
    const heading = box('library-heading',el('h3','t-section',label));
    const tiles = icons.map(name => {
      const tile=el('button','pv-tile');
      const code=el('code','',name);
      tile.append(draw(name),code);
      tile.title=screenText.copyName+name;
      tile.onclick=async()=>{
        try{await navigator.clipboard.writeText(name);toast(screenText.copiedName+name,'success');}
        catch{document.getSelection()?.selectAllChildren(code);toast(screenText.manualName);}
      };
      grid.append(tile);
      return tile;
    });
    chapter.append(heading,grid);
    entries.push({grid,heading,tiles,label});
  }
  chapter.append(empty);
  function refresh(query = '') {
    let total = 0;
    for (const {grid,heading,tiles,label} of entries) {
      for (const tile of tiles) {
        tile.hidden = !(label + ' ' + tile.textContent).toLowerCase().includes(query.trim().toLowerCase());
        if (!tile.hidden) total++;
      }
      grid.hidden = heading.hidden = tiles.every(tile => tile.hidden);
    }
    count.textContent = galleryText.iconCount(total);
    empty.hidden = total > 0;
    if (id === 'icons') measure();
  }
  refresh();
}
const grouped = new Set(ICON_GROUPS.flatMap(group => group.icons));
const extra = Object.keys(ICONS).filter(name => !grouped.has(name));
library('icons',galleryText.icons,'sparkles',[...ICON_GROUPS,...(extra.length ? [{label:galleryText.brandsOther,icons:extra}] : [])],name => ui.iconEl(name));
library('brands',galleryText.providerIcons,'server',[{label:i18n.settings.provider,icons:Object.keys(window.providerImages)}],name => ui.providerIcon(name));

section('sources',galleryText.sources,'bookmark');
const references = box('references');
for (const [name,url] of [
  [galleryText.fluentType,'https://fluent2.microsoft.design/typography'],
  [galleryText.fluentLayout,'https://fluent2.microsoft.design/layout'],
  [galleryText.fluentInput,'https://fluent2.microsoft.design/components/web/react/core/input/usage/'],
  [galleryText.appleButton,'https://developer.apple.com/design/human-interface-guidelines/buttons'],
  [galleryText.materialType,'https://m3.material.io/styles/typography/applying-type'],
  [galleryText.materialColor,'https://m3.material.io/styles/color/the-color-system/'],
  [galleryText.materialProgress,'https://m3.material.io/components/loading-indicator/accessibility'],
  [galleryText.wcagText,'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html'],
  [galleryText.wcagGraphics,'https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html'],
]) {
  const link = Object.assign(el('a','pv-link',name),{href:url,target:'_blank',rel:'noopener noreferrer'});
  references.append(link);
}
chapter.append(references);
// Keep the guide and the working examples in one navigable index.
const guidance={
  guide:screenText.measureGuide,
  type:screenText.typeGuide,
  color:screenText.contrastGuide,
  space:screenText.spaceGuide,
  buttons:screenText.actionGuide,
  inputs:screenText.fieldGuide,
  lists:screenText.listGuide,
  chat:screenText.chatGuide,
  answer:screenText.toolGuide,
  forms:screenText.settingsGuide,
  providers:screenText.directoryGuide,
  layers:screenText.modalGuide,
  icons:screenText.iconGuide,
  brands:screenText.brandGuide,
};
const order=['guide','type','color','space','buttons','inputs','lists','chat','answer','forms','providers','models','layers','icons','brands','sources'];
for(const id of order){
  const node=document.getElementById(id);
  const link=toc.querySelector(`[href="#${id}"]`);
  catalog.append(node);
  toc.append(link);
  const heading=node.querySelector('h2');
  if(guidance[id]) heading.after(el('p','atlas-note',guidance[id]));
  heading.dataset.index=String(order.indexOf(id)+1).padStart(2,'0');
}
const chapters=[...catalog.children];
touchTargets(catalog);
const hero=box('atlas-intro',el('span','atlas-kicker','SENSE   /   UI'),el('h1','',screenText.guidelines));
const shortcuts=box('atlas-links');
for(const [title,url,glyph] of [[screenText.chat,'?home','chat'],[screenText.settings,'?settings','settings'],[galleryText.model,'?providers','cpu']]){
  const link=el('a'); link.href=url; link.append(ui.iconEl(glyph),title);shortcuts.append(link);
}
hero.append(shortcuts);
catalog.prepend(hero);
const focusChapter=()=>chapters.find(node=>'#'+node.id===location.hash)?.scrollIntoView({block:'start'});
if(location.hash) requestAnimationFrame(focusChapter);

function syncNav() {
  const index = chapters.findLastIndex(node => node.getBoundingClientRect().top <= parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 8);
  const current = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2 ? chapters.length - 1 : Math.max(index,0);
  [...toc.children].forEach((a,i) => {
    if (i === current && !a.hasAttribute('aria-current')) {
      a.setAttribute('aria-current','location');
      if (toc.scrollWidth > toc.clientWidth) toc.scrollLeft = a.offsetLeft - 12;
      else if (a.offsetTop < toc.scrollTop || a.offsetTop + a.offsetHeight > toc.scrollTop + toc.clientHeight) toc.scrollTop = a.offsetTop - 16;
    } else if (i === current) return;
    else a.removeAttribute('aria-current');
  });
}
addEventListener('scroll',syncNav,{passive:true});
addEventListener('resize',()=>requestAnimationFrame(()=>{measure();syncNav();}));
document.fonts.ready.then(measure);
measure();
syncNav();
