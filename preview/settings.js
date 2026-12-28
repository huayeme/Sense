// The settings session belongs to the current preview document, never to the server.
function createSettingsPreview({background,profile,preview,getTheme,setTheme,onChange=()=>{}}) {
  const {settings:labels,workspace:w,security:sec,prompts:pr,chat}=i18n;
  const s={...labels,theme:'主题',toolDetails:'工具详情',
    reserveTokens:'预留量',keepTokens:'近期消息保留量'};
  const mobile=matchMedia('(max-width:53.75em)');
  const prefs={greeting:true,showThinking:false,toolDetails:'expanded',thinking:'auto',system:'',
    autoCompress:true,reserveTokens:16384,keepTokens:20000,transport:'auto',warmup:'off',
    minimal:1024,low:2048,medium:8192,high:16384,autoRetry:true,retries:3,retryDelay:2000,idleTimeout:60000,
    duration:'30',signedIn:true};
  const spaces=['书房设计','阅读笔记','日常计划'].map(name=>({name,path:'~/Documents/'+name,trust:'trust',prompt:'',skills:{'文档检索':true,'图片处理':false}}));
  let space=spaces[0];
  const archives=['书桌选购清单','装修预算'];
  const pages={
    general:[s.profile,'user',labels.general,s.avatar,s.displayName],
    appearance:['外观与阅读','palette',labels.theme,s.greeting,s.showThinking,labels.toolDetails,s.toolDetails],
    models:[s.models,'cpu','默认设置',s.defaultProvider,s.defaultModel,s.defaultThinking],
    workspace:[s.workspace,'folder',w.current,w.name,w.directory,w.trustPolicy],
    privacy:[s.privacy,'database',s.importChat],
    security:[sec.title,'shield',sec.sessions,sec.duration,sec.current,sec.logout,'退出登录','重新登录'],
    advanced:[s.advanced,'wrench',s.thinkingBudget,s.transport,s.warmup,s.connection,s.retryTimeout,s.autoRetry,s.retries,s.retryDelay,s.idleTimeout],
    providers:['管理服务商','cpu',s.provider,'添加模型'],system:[pr.system,'fileText'],
    compress:[s.compression,'layers','Token 预算',labels.reserveTokens,s.autoCompress,s.reserveTokens,s.keepTokens],
    switcher:[w.switchWorkspace,'folder',w.favorites,w.path],project:[pr.project,'fileText'],skills:[w.extensions,'plug'],
    archive:[s.archived,'archive'],password:[sec.change,'lock',sec.oldPassword,sec.newPassword,sec.confirm],
  };
  const parents={providers:'models',system:'models',compress:'models',switcher:'workspace',project:'workspace',skills:'workspace',archive:'privacy',password:'security'};
  const groups=[['general'],['appearance','models','workspace'],['privacy','security'],['advanced']];
  const {page}=preview;
  return function openSettings() {
    const history=[];
    let id=mobile.matches ? '' : 'general', railScroll=0, original;
    let closeSettings,discardAvatar;
    ui.openModal({title:chat.systemSettings,background,canClose:async()=>{closeSettings();return false;},render(body,close){
      const panel=box('pv-preferences');
      const rail=el('nav','pv-pref-rail');
      rail.ariaLabel=chat.systemSettings;
      const links=box('pv-pref-links');
      const dismiss={label:i18n.ui.closeTitle(chat.systemSettings),onClick:()=>closeSettings()};
      const {root:railBar,heading:railTitle}=settingsHeader('设置',dismiss);
      const find=ui.createSearchInput({placeholder:s.searchSettings,label:s.searchSettings,onChange:()=>{railScroll=0;renderLinks();}});
      rail.append(railBar,find.root,links);
      const {root:bar,heading,back}=settingsHeader('',dismiss,{label:i18n.ui.back,onClick:goBack});
      const content=box('pref-scroll pv-pref-content');
      const detail=box('pv-pref-detail',bar,content);
      panel.append(rail,detail);
      body.append(panel);
      function releaseProviders(){
        if (!original) return;
        preview.resetNavigation();
        if (original.parent) original.parent.insertBefore(page,original.next);
        else page.remove();
        original=null;
      }
      closeSettings=()=>{
        discardAvatar?.();
        releaseProviders();
        mobile.removeEventListener('change',resize);
        close();
      };
      function resize(){
        if (!mobile.matches && !id) { id='general';draw();return; }
        rail.hidden=mobile.matches && !!id;
        back.hidden=!mobile.matches&&!parents[id];
        rail.scrollTop=railScroll;
      }
      mobile.addEventListener('change',resize);
      panel.addEventListener('keydown',event=>{
        if (event.key!=='Escape'||event.defaultPrevented||event.isComposing||document.querySelector('.ui-menu')) return;
        event.preventDefault();
        if (id && (mobile.matches||parents[id])) goBack();
        else if (find.input.value) {find.input.value='';find.input.dispatchEvent(new Event('input'));find.input.focus();}
        else closeSettings();
      });
      function goBack(){
        if (id==='providers' && preview.back()) return;
        const previous=history.pop();
        const from=id;
        id=previous?.id || (!mobile.matches && parents[id]) || '';
        draw(previous?.scroll,from);
      }
      function open(next,fromRail=false){
        if (fromRail) {
          railScroll=rail.scrollTop;
          history.length=0;
          if (mobile.matches) history.push({id:'',scroll:railScroll});
        } else history.push({id,scroll:content.scrollTop});
        id=next;
        draw();
      }
      function entry(key,status='',fromRail=false){
        const [label,glyph]=pages[key];
        const account=key==='general';
        const node=el('button','pv-pref-entry');
        node.type='button'; node.dataset.key=key;
        if (fromRail && (parents[id]||id)===key) node.ariaCurrent='page';
        node.onclick=()=>open(key,fromRail);
        if (account || fromRail) node.append(account?ui.createAvatar(profile).root:ui.iconEl(glyph));
        node.append(account?box('pv-pref-identity',el('strong','',profile.displayName),caption(label)):el('span','pv-pref-label',label));
        if (status) node.append(el('span','pv-pref-status',status));
        node.append(ui.iconEl('chevronRight','pv-pref-arrow'));
        return node;
      }
      function renderLinks(){
        const query=find.input.value.trim().toLowerCase();
        const status={appearance:s[getTheme()],models:preview.preferred?.name,workspace:space.name,security:prefs.signedIn?'已登录':'未登录'};
        links.replaceChildren();
        if (query) {
          const hits=Object.keys(pages).filter(key=>[...pages[key].slice(2),pages[key][0],key==='general'?profile.displayName:status[key]].some(text=>text?.toLowerCase().includes(query)));
          if (!hits.length) links.append(ui.createEmptyState({title:'未找到相关设置'}));
          else links.append(box('pv-pref-group',...hits.map(key=>entry(key,parents[key]?pages[parents[key]][0]:'',true))));
        } else for (const group of groups) links.append(box('pv-pref-group',...group.map(key=>entry(key,status[key],true))));
      }
      function draw(scroll=0,focusKey){
        if (id!=='providers') releaseProviders();
        const listOnly=!id;
        rail.hidden=mobile.matches&&!listOnly;
        panel.classList.toggle('pv-pref-directory',id==='providers');
        detail.hidden=listOnly;
        back.hidden=!mobile.matches&&!parents[id];
        renderLinks();rail.scrollTop=railScroll;
        discardAvatar?.();
        discardAvatar=undefined;
        content.replaceChildren();
        if (id) {
          heading.textContent=pages[id][0];
          renderPage();
          content.scrollTop=scroll;
        }
        const target=id?content:rail;
        const focus=focusKey && target.querySelector(`[data-key="${focusKey}"]`);
        (focus || (id?heading:railTitle)).focus({preventScroll:true});
        const query=find.input.value.trim();
        if (query && !focusKey && id) {
          const labels=[...content.querySelectorAll('.ui-row-label,.pv-pref-caption')];
          const hit=labels.find(node=>node.innerText===query) || labels.find(node=>node.innerText.toLowerCase().includes(query.toLowerCase()));
          hit?.scrollIntoView({block:'center',container:'nearest'});
        }
      }
      function group(label,...items){
        content.append(settingsPanel(label,items));
      }
      const value=text=>el('span','pv-pref-value',text);
      const location=text=>el('span','pv-pref-value pv-pref-location',text);
      const action=(label,run,variant='')=>button(label,{variant,onClick:run});
      function update(key,val){prefs[key]=val;onChange(prefs,key);renderLinks();}
      function toggle(key,label=s[key],after){
        return ui.createSwitchRow(label,{checked:prefs[key],onChange:next=>{update(key,next);after?.(next);}}).root;
      }
      function choose(label,selected,items,onChange,segmented=false){
        const options=items.map(([value,label])=>({value,label}));
        const control=(segmented?ui.createSegmented:ui.createSelect)({label,value:selected,options,onChange});
        return row(label,control.root);
      }
      function count(key,label=s[key],minimum=0){
        return numberSetting(label,prefs[key],minimum,next=>{prefs[key]=next;});
      }
      function refresh(){draw(content.scrollTop);}
      function renderPage(){
        if (id==='general') {
          const name=input('',profile.displayName);name.maxLength=48;
          const field=ui.createField(name,{label:s.displayName});
          const avatar=ui.createAvatar(profile);
          const file=Object.assign(el('input'),{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:true});
          const clear=action(s.clear,()=>setAvatar(''),'destructive');
          const submit=action(pr.save,save,'primary');
          let draft=profile.avatar || '';
          discardAvatar=()=>{if(draft && draft!==profile.avatar)URL.revokeObjectURL(draft);};
          function sync(){
            const displayName=name.value.trim();
            avatar.update({displayName:displayName||profile.displayName,avatar:draft});
            clear.hidden=!draft;
            submit.disabled=displayName===profile.displayName && draft===(profile.avatar||'');
          }
          function setAvatar(url){discardAvatar();draft=url;sync();}
          file.onchange=async()=>{
            const image=file.files[0];if(!image)return;
            file.value='';
            if(!['image/png','image/jpeg','image/webp'].includes(image.type))return toast(s.invalidAvatar,'error');
            const url=URL.createObjectURL(image);
            const check=new Image();check.src=url;
            try {await check.decode();} catch {URL.revokeObjectURL(url);return toast(s.invalidAvatar,'error');}
            if(!file.isConnected){URL.revokeObjectURL(url);return;}
            setAvatar(url);
          };
          function save(){
            if(submit.disabled)return;
            if(!name.value.trim())return field.fail('请输入显示名称');
            if(profile.avatar && profile.avatar!==draft)URL.revokeObjectURL(profile.avatar);
            profile.avatar=draft;
            profile.displayName=name.value=name.value.trim();
            sync();onChange(prefs,'profile');renderLinks();
          }
          name.oninput=sync;
          name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)save();};
          sync();
          content.append(settingsPanel('',[row(s.avatar,[avatar.root,file,action(s.change,()=>file.click()),clear]),
            row(s.displayName,field.root)],submit));
        } else if(id==='appearance') {
          group('',choose(s.theme,getTheme(),['system','light','dark'].map(key=>[key,s[key]]),next=>{setTheme(next);renderLinks();},true));
          group('',toggle('greeting'),toggle('showThinking'),choose(s.toolDetails,prefs.toolDetails,[['expanded',s.expanded],['collapsed',s.collapsed]],v=>update('toolDetails',v),true));
        } else if(id==='models') {
          const active=preview.directory.filter(p=>p.connection && p.models.some(m=>m.enabled));
          const model=preview.preferred;
          const provider=active.find(p=>p.models.includes(model));
          const levels=[['auto',s.modelDefault],...(model?levelOptions(model).map(item=>[item.value,item.label]):[])];
          if(!levels.some(([key])=>prefs.thinking===key)) prefs.thinking='auto';
          group('',entry('providers',`已连接 ${preview.directory.filter(p=>p.connection).length} 个`));
          group('默认设置',choose(s.provider,provider?.id||'',[['',catalogText.notSet],...active.map(p=>[p.id,p.name])],key=>{
            preview.setDefault(active.find(p=>p.id===key)?.models.find(m=>m.enabled));refresh();
          }),row('模型',preview.defaultPicker(refresh)),choose('思考等级',prefs.thinking,levels,v=>update('thinking',v)));
          group('',entry('system'),entry('compress',prefs.autoCompress?'已开启':'已关闭'));
        } else if(id==='providers') {
          if(!original){original={parent:page.parentNode,next:page.nextSibling};preview.resetNavigation();}
          content.append(page);
        } else if(id==='compress') {
          group('',toggle('autoCompress',s.autoCompress,refresh));
          if(prefs.autoCompress)group('Token 预算',count('reserveTokens',s.reserveTokens,1),count('keepTokens',s.keepTokens,1));
        } else if(id==='project'||id==='system') {
          const target=id==='project'?space:prefs,key=id==='project'?'prompt':'system';
          const editor=Object.assign(ui.createTextarea(),{rows:9,value:target[key],ariaLabel:pages[id][0]});
          content.append(settingsPanel('',[editor],action(pr.save,()=>{target[key]=editor.value;goBack();},'primary')));
        } else if(id==='workspace') {
          group('',row(w.name,location(space.name)),row(w.directory,location(space.path)),
            choose(w.trustPolicy,space.trust,[['trust',w.trusted],['block',w.blocked]],v=>{space.trust=v;},true));
          group('',entry('switcher'),entry('project'),entry('skills'));
        } else if(id==='switcher') {
          group('已收藏',...spaces.map(item=>row(item.name,item===space?ui.iconEl('check'):ui.iconEl('chevronRight'),{description:item.path,onClick:()=>{space=item;goBack();}})));
          const path=input('');
          const field=ui.createField(path,{label:w.path});
          content.append(settingsPanel(w.path,[field.root],action(w.switch,()=>{
            const dir=path.value.trim();if(!dir)return field.fail('请输入工作区路径');
            space=spaces.find(item=>item.path===dir) || {name:dir.split(/[\\/]/).filter(Boolean).pop()||dir,path:dir,trust:'block',prompt:'',skills:{}};
            if(!spaces.includes(space))spaces.push(space);goBack();
          },'primary')));
        } else if(id==='skills') {
          if(space.trust==='block'||!Object.keys(space.skills).length)content.append(ui.createEmptyState({icon:'plug',title:space.trust==='block'?w.untrusted:w.empty}));
          else group('',...Object.keys(space.skills).map(label=>ui.createSwitchRow(label,{checked:space.skills[label],onChange:v=>{space.skills[label]=v;}}).root));
        } else if(id==='privacy') {
          group('',entry('archive',String(archives.length)),row(s.importChat,ui.iconEl('upload'),{onClick:()=>{
            const file=Object.assign(el('input'),{type:'file',accept:'.json,.jsonl'});
            file.onchange=()=>{const selected=file.files[0];if(!selected)return;
              if(!/\.jsonl?$/i.test(selected.name))return toast('请选择 JSON 或 JSONL 文件','error');
              archives.unshift(selected.name);open('archive');};file.click();
          }}));
        } else if(id==='archive') {
          if(!archives.length) content.append(ui.createEmptyState({icon:'archive',title:'暂无已归档对话'}));
          else group('',...archives.map((name,index)=>row(name,action('删除',()=>ui.openConfirmDialog({title:'删除对话？',description:'删除后无法恢复。',onConfirm:()=>{archives.splice(index,1);refresh();}}),'destructive'))));
        } else if(id==='security') {
          if(prefs.signedIn){
            group('',choose(sec.duration,prefs.duration,['1','7','30','90','0'].map(n=>[n,n==='0'?sec.forever:sec.days(n)]),v=>update('duration',v)),
              row(sec.current,value('此设备')),entry('password'));
            const logout=row('退出登录',[],{onClick:()=>ui.openConfirmDialog({title:'退出登录？',onConfirm:()=>{prefs.signedIn=false;refresh();}})});
            logout.classList.add('pv-pref-danger');
            group('',logout);
          } else group('',row('重新登录',[],{onClick:()=>{prefs.signedIn=true;refresh();}}));
        } else if(id==='password') {
          const fields=[sec.oldPassword,sec.newPassword,sec.confirm].map(label=>{
            const control=Object.assign(input(''),{type:'password',autocomplete:'off',maxLength:128});
            const field=ui.createField(control,{label,showLabel:true});
            return {control,field};
          });
          content.append(settingsPanel('',fields.map(item=>item.field.root),action(pr.save,()=>{
            const [old,next,repeat]=fields;
            if(!old.control.value)return old.field.fail('请输入当前密码');
            if(next.control.value.length<8)return next.field.fail('新密码至少需要 8 个字符');
            if(!/^[!-~]+$/.test(next.control.value))return next.field.fail('仅限英文字母、数字和半角符号');
            if(!repeat.control.value)return repeat.field.fail('请再次输入新密码');
            if(next.control.value!==repeat.control.value)return repeat.field.fail('两次输入的密码不一致');
            goBack();
          },'primary')));
        } else if(id==='advanced') {
          group(s.thinkingBudget,...['minimal','low','medium','high'].map(key=>count(key,levelNames[key])));
          group(s.connection,choose(s.transport,prefs.transport,[['auto',chat.auto],['sse','SSE'],['websocket','WebSocket']],v=>update('transport',v)),
            choose(s.warmup,prefs.warmup,[['off',chat.close],['streaming',i18n.advanced.stream],['idle',i18n.advanced.idle]],v=>update('warmup',v)));
          group(s.retryTimeout,toggle('autoRetry',s.autoRetry,refresh),...(prefs.autoRetry?[count('retries'),count('retryDelay')]:[]),count('idleTimeout'));
        }
      }
      draw();
    }});
  };
}
