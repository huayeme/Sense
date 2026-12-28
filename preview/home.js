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
const list = box('home-history');
const body = box('home-body');
const foot = box('home-foot');
const brand = () => Object.assign(el('img'),{src:'sense.svg',alt:'',width:24,height:24});
const profile = {displayName:galleryText.displayName};
const user = el('span','pv-user-name t-body',profile.displayName);
const avatar = ui.createAvatar(profile);
const fresh = () => ({starred:false,title:t.newTitle,turns:[],draft:'',files:[],quote:''});
const history = galleryText.homeThreads.map(([title,question,answer],index)=>({
  ...fresh(), title, turns:[{question,answer}], starred:index===0,
  meta:[galleryText.minutesAgo,galleryText.yesterday,galleryText.tuesday,galleryText.monday][index],
}));
let active = fresh(), greeting = true, theme = 'light';
const create = () => select(fresh());
side.append(ui.createTopbar([brand(),el('span','t-heading','Sense')],[collapse],'sidebar'),
  box('home-create',button(t.create,{icon:'newChat',onClick:create})),list,
  box('home-profile pv-profile',avatar.root,user,icon('settings',{label:t.systemSettings,onClick:settings})));
pane.append(ui.createTopbar([expand,title],[icon('search',{label:t.search,onClick:search})],'chat'),body,foot);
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
      list.append(view.root);
    }
  }
}
function search() {
  ui.openGlobalSearchDialog({placeholder:t.search,search(query){
    const matches = text=>text?.toLowerCase().includes(query.toLowerCase());
    const items = history.flatMap(item=>{
      const detail = item.turns.flatMap(turn=>[turn.question,turn.answer]).find(matches);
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
function settings() {
  const labels=i18n.settings;
  ui.openModal({title:t.systemSettings,background:frame,canClose:async()=>true,render(content,close,cancel){
    const name=Object.assign(ui.createInput(),{value:profile.displayName,ariaLabel:labels.displayName});
    let selected=theme;
    const themes=ui.createSegmented({label:labels.theme,value:theme,options:['system','light','dark'].map(value=>({value,label:labels[value]})),onChange:value=>{selected=value;}});
    const show=ui.createSwitchRow(labels.greeting,{checked:greeting});
    content.append(settingsPanel(labels.appearance,[ui.createSettingRow(labels.displayName,name),ui.createSettingRow(labels.theme,themes.root),show.root]));
    ui.setFormActions(content,{secondary:cancel,submit:button(i18n.prompts.save,{variant:'primary',onClick(){
      theme=selected; applyTheme(); greeting=show.input.checked;
      user.textContent=profile.displayName=name.value.trim() || profile.displayName;
      avatar.update(profile); close(); renderChat();
    }})});
  }});
}
const provider=window.previewProviders.find(p=>p.id==='deepseek');
const models=provider.models.map(model=>({model,providerId:provider.id,value:model.id,label:model.name}));
let model=models.find(item=>item.value==='deepseek-v4-pro') || models[0], level='auto';
function choices(composer) {
  composer.setModel({groups:[{label:provider.name,items:models}],choice:model,label:model.label,
    onChange:next=>{model=next; level='auto'; choices(composer);}});
  const names={off:t.close,minimal:i18n.settings.minimal,low:t.low,medium:t.medium,high:t.high,xhigh:t.extraHigh,max:i18n.settings.maximum};
  const items=[{value:'auto',label:t.auto},...(model.model.thinking ? model.model.levels : []).map(value=>({value,label:names[value] || value}))];
  composer.setThinking({items,current:items.find(item=>item.value===level) || items[0],unconfigured:false,
    onChange:item=>{level=item.value;choices(composer);}});
}
let composer, attachments, quote;
function select(item) {
  sidebar.close();
  active.files=attachments.files;
  active=item;
  renderList(); renderChat();
}
function actions(text,reply) {
  return box('home-actions',ui.createCopyButton(()=>text,{label:reply?t.copyReply:t.copyQuestion}),
    icon('quote',{label:reply?t.quoteReply:t.quoteQuestion,onClick:()=>{
      quote.setText(active.quote=text);composer.focus();
    }}));
}
function send(question,files) {
  if (!active.turns.length) active.title=(question || files[0].name).slice(0,48);
  const index=history.indexOf(active);
  if (index>=0) history.splice(index,1);
  history.unshift(active);
  active.meta=t.justNow;
  active.turns.push({question,files,quote:active.quote});
  active.draft=active.quote=''; active.files=[];
  renderList();renderChat();
  if (!compact.matches) composer.focus();
}
function renderChat() {
  const empty=!active.turns.length;
  title.textContent=active.title;
  body.classList.toggle('empty-mode',empty);
  body.replaceChildren(); foot.replaceChildren(); foot.hidden=empty;
  quote=ui.createQuoteBar(active.quote,()=>quote.setText(active.quote=''));
  attachments=ui.createAttachmentBar({above:true,files:active.files});
  composer=createComposer({dropTarget:pane,attachments,mobile:compact.matches,empty,
    onDraft:text=>{active.draft=text;},onSend:send,onStop(){},onConfigureModel:settings,onUnavailable:ui.showToast});
  choices(composer);
  composer.update({draft:active.draft,placeholder:empty?t.placeholder:t.followUp,archived:false,loading:false,waiting:false,blocked:false,running:false,compacting:false,canStop:false});
  if (empty) {
    if (greeting) body.append(box('pv-greeting',brand(),el('h1','t-title',galleryText.welcome(profile.displayName))));
    body.append(composer.root);
    return;
  }
  const stream=box('home-stream');
  for (const turn of active.turns) {
    const prompt=box('home-question pv-question t-body');
    if (turn.quote) prompt.append(ui.createQuoteBar(turn.quote).root);
    if (turn.files?.length) prompt.append(ui.createAttachmentBar({files:turn.files,readOnly:true}).root);
    if (turn.question) prompt.append(el('span','',turn.question),actions(turn.question,false));
    stream.append(prompt);
    if (turn.answer) {
      const answer=renderAnswer({parts:[{role:'assistant',text:turn.answer}]},{thinking:false,tools:'expanded'});
      stream.append(box('home-answer',...answer,actions(turn.answer,true)));
    } else stream.append(el('span','pv-local-note t-caption',galleryText.localMessage));
  }
  body.append(stream); enhanceMarkdown(stream);
  foot.append(quote.root,composer.root);
  body.scrollTop=body.scrollHeight;
}
compact.addEventListener('change',()=>{active.files=attachments.files; renderList();renderChat();});
renderList(); renderChat();
