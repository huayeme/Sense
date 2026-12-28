// Standalone chat view. Sessions, drafts and attachments never leave this page.
const { el, createIconButton: icon } = ui;
const t = i18n.chat;
const compact = matchMedia('(max-width: 53.75em)');
const frame = box('home-frame pv-home');
const side = el('aside','home-side pv-side');
side.ariaLabel = i18n.ui.sidebar;
const pane = el('main','home-pane');
const expand = icon('sidebar',{label:t.expandSidebar});
const collapse = icon('sidebar',{label:t.collapseSidebar});
const title = el('span','t-heading');
const list = box('home-history pv-sessions');
const body = box('home-body');
const foot = box('home-foot');
const brand = () => Object.assign(el('img'),{src:'sense.svg',alt:'',width:24,height:24});
const profile = {displayName:galleryText.displayName};
const user = el('span','pv-user-name t-body',profile.displayName);
const avatar = ui.createAvatar(profile);
const fresh = () => ({starred:false,title:t.newTitle,turns:[],selection:{},draft:'',files:[],quote:''});
const history = galleryText.homeThreads.map(([title,question,answer],index)=>({
  ...fresh(), title, turns:[{question,answer}], starred:index===0,
  meta:[galleryText.minutesAgo,galleryText.yesterday,galleryText.tuesday,galleryText.monday][index],
}));
// The shelf calculation uses the room dimensions already present in the document.
history[1].turns[0].details=[
  {role:'thinking',text:galleryText.verification},
  {role:'tool',name:'read',args:{file:galleryText.dimensionsFile},status:'done',text:galleryText.roomHeight},
];
let pending = fresh(), active = pending, greeting = true, theme = 'light';
function create() {
  if (active===pending) pending.files=attachments.files;
  if (!pending.draft && !pending.files.length) pending=fresh();
  select(pending);
}
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const startChat = newChatButton(t.create,create);
const find = button('搜索对话',{variant:'ghost',icon:'search',onClick:search});
find.append(el('kbd','',mac?'⌘ K':'Ctrl K'));
find.setAttribute('aria-keyshortcuts',mac?'Meta+k':'Control+k');
side.append(ui.createTopbar([brand(),el('span','t-heading','Sense')],[collapse],'sidebar'),
  box('home-create',startChat,find),list,
  box('home-profile pv-profile',avatar.root,user,icon('settings',{label:t.systemSettings,onClick:settings})));
const quickNew=icon('newChat',{label:t.create,onClick:create});
const top=ui.createTopbar([expand,title],[icon('search',{label:t.search,onClick:search}),quickNew],'chat');
pane.append(top,body,foot);
frame.append(side,pane);
document.body.replaceChildren(frame);
const sidebar = mountSidebar({frame,side,pane,expand,collapse,compact,warmRecent(){}});
setupMarkdown(body);

function renderList() {
  list.replaceChildren();
  for (const starred of [true,false]) {
    const entries = history.filter(item=>!!item.starred===starred);
    if (!entries.length) continue;
    list.append(el('div','pv-session-group t-group',starred?t.favorite:t.recent));
    for (const item of entries) {
      const view = createSessionRow({mode:'sidebar',mobile:compact.matches,onOpen:()=>select(item),
        onRename(text) {
          item.title=text.trim() || item.title;
          if (item===active) title.textContent=item.title;
          return item.title;
        },
        onMenu(trigger) {
          ui.openPopoverMenu({trigger,groups:[{items:[
            {value:'rename',label:t.rename,icon:'edit'},
            {value:'star',label:item.starred?t.unfavorite:t.favorite,icon:'star'},
          ]},{dividerBefore:true,items:[{value:'delete',label:t.deleteChat,icon:'trash',variant:'destructive'}]}],
          onSelect({value}) {
            if (value==='rename') return queueMicrotask(view.rename);
            if (value==='star') { item.starred=!item.starred; return renderList(); }
            ui.openConfirmDialog({title:t.deleteTitle,description:t.deleteWarning(item.title),onConfirm(){
              history.splice(history.indexOf(item),1);
              if (item===active) create(); else renderList();
            }});
          }});
        }});
      view.sync({name:item.title,meta:item.meta,active:item===active});
      view.root.classList.toggle('starred',starred);
      view.root.prepend(ui.iconEl(starred?'star':'chat','thread-symbol'));
      list.append(view.root);
    }
  }
}
function search() {
  ui.openGlobalSearchDialog({placeholder:t.search,search(query){
    const matches = text=>text?.toLowerCase().includes(query.toLowerCase());
    const items = history.flatMap(item=>{
      const detail = item.turns.flatMap(turn=>[turn.question,turn.answer && replyText(turn),turn.quote,
        ...(turn.files || []).map(file=>file.name)]).find(text=>text && matches(text));
      return detail || matches(item.title) ? [{title:item.title,detail,item}] : [];
    });
    return [{label:t.conversation,icon:'chat',items}];
  },onSelect:result=>select(result.item)});
}
document.addEventListener('keydown',event=>{
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k' && !ui.hasOpenLayer()) {
    event.preventDefault(); search();
  }
});
const system = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  document.documentElement.dataset.theme = theme==='system' ? (system.matches?'dark':'light') : theme;
}
system.addEventListener('change',applyTheme);
const providerPage=el('section','');
providerPage.id='models';
providerPage.append(el('h2','t-title',i18n.settings.models));
const preview=providerPreview(providerPage,frame,()=>active.selection);
const appearance={thinking:false,tools:'expanded'};
let unbind;
const openSettings=createSettingsPreview({background:frame,profile,preview,
  getTheme:()=>theme,setTheme:value=>{theme=value;applyTheme();},
  onChange:(prefs,key)=>{
    greeting=prefs.greeting;
    user.textContent=profile.displayName;
    avatar.update(profile);
    if (key==='showThinking' || key==='toolDetails') {
      appearance.thinking=prefs.showThinking;
      appearance.tools=prefs.toolDetails;
      syncAnswerAppearance(body,appearance);
    }
    if (!active.turns.length) {
      const heading=body.querySelector('.pv-greeting');
      if (!greeting) heading?.remove();
      else if (heading) heading.replaceWith(welcome());
      else body.prepend(welcome());
    }
  }});
function settings(){ sidebar.close(); openSettings(); }
function bindChoices(){
  unbind?.();
  unbind=preview.bindComposer(composer);
}
function welcome(){
  const heading=el('h1','t-title',galleryText.welcome(profile.displayName));
  heading.title=heading.textContent;
  const horizon=Object.assign(el('img'),{src:'horizon.svg',alt:'',width:440,height:112});
  return box('pv-greeting',horizon,heading);
}
let composer, attachments, quote;
function select(item) {
  sidebar.close();
  active.files=attachments.files;
  active=item;
  renderList(); renderChat();
}
function replyView(turn) {
  return renderAnswer({parts:[...(turn.details || []),{role:'assistant',text:turn.answer}]},appearance);
}
// Read the rendered message before Markdown enhancement adds tool buttons.
function replyText(turn,view) {
  if (turn.plain===undefined) {
    const copy=view ? view.cloneNode(true) : replyView(turn).at(-1);
    for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
    turn.plain=copy.textContent.trim();
  }
  return turn.plain;
}
function actions(turn,reply=false) {
  return messageActions({text:reply?turn.answer:turn.question,copyLabel:reply?t.copyReply:t.copyQuestion,
    quoteLabel:reply?t.quoteReply:t.quoteQuestion,
    onQuote:()=>{quote.setText(active.quote=reply?replyText(turn):turn.question);composer.focus();}});
}
function send(question,files) {
  if (active===pending) pending=fresh();
  if (!active.turns.length) active.title=Array.from((question || files[0].name).replace(/\s+/g,' ')).slice(0,48).join('');
  const index=history.indexOf(active);
  if (index>=0) history.splice(index,1);
  history.unshift(active);
  active.meta=t.justNow;
  active.turns.push({question,files,quote:active.quote});
  active.draft=active.quote=''; active.files=[];
  renderList();renderChat();
  if (!compact.matches) composer.focus();
}
// Keep the original disclosure and appearance controls; present tool output in reading order.
function decorateTools(nodes,details=[]) {
  const symbols={done:'checkCircle',failed:'alert',stopped:'stop'};
  details.forEach((part,index)=>{
    if(part.role!=='tool') return;
    const panel=nodes[index];
    const head=panel.querySelector('summary');
    const status=head.querySelector('.ui-details-meta');
    status.ariaLabel=status.title=status.textContent;
    status.setAttribute('role','img');
    status.dataset.status=part.status;
    status.replaceChildren(part.status==='running'?ui.createSpinner():ui.iconEl(symbols[part.status]));
    const file=part.args?.file;
    head.replaceChildren(ui.iconEl('fileText'),el('span','tool-name',part.name==='read'?'读取文件':part.name),
      el('span','tool-target',file||''),status,head.querySelector('.ui-details-chev'));
    if(file && part.name==='read' && Object.keys(part.args).length===1) {
      panel.querySelector('.ui-details-body').textContent=part.text;
    }
  });
}
function renderChat() {
  const empty=!active.turns.length;
  title.textContent=empty?'Sense':active.title;
  top.classList.toggle('intro',empty);
  body.classList.toggle('empty-mode',empty);
  body.replaceChildren(); foot.replaceChildren(); foot.hidden=empty;
  attachments=ui.createAttachmentBar({above:true,files:active.files});
  composer=createComposer({dropTarget:pane,attachments,mobile:compact.matches,empty,
    onDraft:text=>{active.draft=text;},onSend:send,onStop(){},onConfigureModel:()=>openSettings('providers'),onUnavailable:ui.showToast});
  quote=composerQuote(composer,active.quote,()=>{active.quote='';});
  bindChoices();
  const thinking=composer.root.querySelector('.ui-thinking-btn');
  thinking.prepend(ui.iconEl('brain','thinking-mark'));
  attachments.addButton.classList.add('attach-button');
  composer.update({draft:active.draft,placeholder:empty?'有什么想聊的？':t.followUp,archived:false,loading:false,waiting:false,blocked:false,running:false,compacting:false,canStop:false});
  if (empty) {
    if (greeting) body.append(welcome());
    body.append(composer.root);
    return;
  }
  const stream=box('home-stream');
  for (const turn of active.turns) {
    const prompt=box('home-question pv-question t-body');
    if (turn.quote) prompt.append(ui.createQuoteBar(turn.quote).root);
    if (turn.files?.length) prompt.append(ui.createAttachmentBar({files:turn.files,readOnly:true}).root);
    if (turn.question) prompt.append(el('span','',turn.question),actions(turn));
    stream.append(prompt);
    if (turn.answer) {
      const answer=replyView(turn);
      replyText(turn,answer.at(-1));
      decorateTools(answer,turn.details);
      const byline=box('byline',brand(),el('strong','','Sense'));
      stream.append(box('home-answer pv-answer',byline,...answer,actions(turn,true)));
    }
  }
  body.append(stream); enhanceMarkdown(stream);
  foot.append(composer.root);
  body.scrollTop=body.scrollHeight;
}
compact.addEventListener('change',()=>{active.files=attachments.files; renderList();renderChat();});
renderList(); renderChat();
if (params.has('providers')) openSettings('providers');
else if (params.has('settings')) settings();
