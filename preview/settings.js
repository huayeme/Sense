// The settings session belongs to the current preview document, never to the server.
function createSettingsPreview({background,profile,preview,getTheme,setTheme,onChange=()=>{}}) {
  const {settings:labels,workspace:w,security:sec,prompts:pr,chat}=i18n;
  const s={...labels,theme:screenText.theme,toolDetails:screenText.tools,
    reserveTokens:screenText.reserve,keepTokens:screenText.recent};
  const mobile=matchMedia('(max-width:53.75em)');
  const prefs={greeting:true,showThinking:false,toolDetails:'expanded',thinking:'auto',system:'',
    autoCompress:true,reserveTokens:16384,keepTokens:20000,transport:'auto',warmup:'off',
    minimal:1024,low:2048,medium:8192,high:16384,autoRetry:true,retries:3,retryDelay:2000,idleTimeout:60000,
    duration:'30',signedIn:true};
  const spaces=[screenText.room,screenText.notes,screenText.daily].map(name=>({name,path:'~/Documents/'+name,trust:'trust',prompt:'',skills:{[screenText.documentSearch]:true,[screenText.imageProcessing]:false}}));
  let space=spaces[0];
  const archives=[screenText.deskList,screenText.budget];
  const durations=['1','7','30','90','0'].map(n=>[n,n==='0'?sec.forever:sec.days(n)]);
  const transports=[['auto',chat.auto],['sse','SSE'],['websocket','WebSocket']];
  const warmups=[['off',chat.close],['streaming',i18n.advanced.stream],['idle',i18n.advanced.idle]];
  const budgets=['minimal','low','medium','high'];
  const pages={
    general:[s.profile,'user',labels.general,s.avatar,s.displayName],
    appearance:[i18n.settings.reading,'palette',labels.theme,s.greeting,s.showThinking,labels.toolDetails,s.toolDetails,s.system,s.light,s.dark,s.expanded,s.collapsed],
    models:[s.models,'cpu',screenText.defaults,s.defaultProvider,s.defaultModel,s.defaultThinking,s.modelDefault],
    workspace:[s.workspace,'folder',w.current,w.name,w.directory,w.trustPolicy,w.trusted,w.blocked],
    privacy:[s.privacy,'database',s.importChat],
    security:[sec.title,'shield',sec.sessions,sec.duration,sec.current,sec.logout,i18n.security.logout,i18n.providers.relogin,...durations.map(([,text])=>text)],
    advanced:[s.advanced,'wrench',s.thinkingBudget,s.transport,s.warmup,s.connection,s.retryTimeout,
      s.autoRetry,s.retries,s.retryDelay,s.idleTimeout,...budgets.map(key=>levelNames[key]),
      ...transports.map(([,text])=>text),...warmups.map(([,text])=>text)],
    providers:[screenText.manageProviders,'cpu',s.provider,i18n.providers.addModel,i18n.providers.apiKey,
      i18n.providers.manageConnection,catalogText.custom,i18n.custom.protocol,i18n.custom.endpoint,
      i18n.providers.headers,i18n.providers.authMethod,i18n.models.id,i18n.models.maxOutput,
      catalogText.contextLimit,catalogText.price,screenText.authorization],
    system:[pr.system,'fileText'],
    compress:[s.compression,'layers',screenText.tokenBudget,labels.reserveTokens,s.autoCompress,s.reserveTokens,s.keepTokens],
    switcher:[w.switchWorkspace,'folder',w.favorites,w.path],project:[pr.project,'fileText'],skills:[w.extensions,'plug',w.resources],
    archive:[s.archived,'archive'],password:[sec.change,'lock',sec.oldPassword,sec.newPassword,sec.confirm],
  };
  const parents={providers:'models',system:'models',compress:'models',switcher:'workspace',project:'workspace',skills:'workspace',archive:'privacy',password:'security'};
  const groups=[['general'],['appearance','models','workspace'],['privacy','security'],['advanced']];
  const {page}=preview;
  return function openSettings() {
    const history=[];
    let id=mobile.matches ? '' : 'general', railScroll=0, original;
    let closeSettings,discardAvatar,isDirty;
    async function leave(proceed){
      if (!isDirty?.() || await confirmDiscard(chat.discardTitle)) proceed();
    }
    ui.openModal({title:chat.systemSettings,background,canClose:async()=>{await closeSettings();return false;},render(body,close){
      const panel=box('pv-preferences');
      const rail=el('nav','pv-pref-rail');
      rail.ariaLabel=chat.systemSettings;
      const links=box('pv-pref-links');
      const dismiss={label:i18n.ui.closeTitle(chat.systemSettings),onClick:()=>closeSettings()};
      const {root:railBar,heading:railTitle}=settingsHeader(screenText.settings,dismiss);
      const find=ui.createSearchInput({placeholder:s.searchSettings,label:s.searchSettings,onChange:()=>{railScroll=0;renderLinks();}});
      find.input.onkeydown=event=>{
        if(event.isComposing)return;
        const first=links.querySelector('button');
        if(event.key==='ArrowDown' && first){event.preventDefault();first.focus();}
        if(event.key==='Enter' && first && find.input.value.trim()){event.preventDefault();first.click();}
      };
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
      closeSettings=()=>leave(()=>{
        discardAvatar?.();
        releaseProviders();
        mobile.removeEventListener('change',resize);
        close();
      });
      function syncNavigation(){
        const directory=id==='providers';
        panel.classList.toggle('pv-pref-directory',directory);
        rail.hidden=directory || (mobile.matches && !!id);
        detail.hidden=!id;
        back.hidden=!mobile.matches&&!parents[id];
      }
      function resize(){
        if (!mobile.matches && !id) { id='general';draw();return; }
        const inRail=rail.contains(document.activeElement);
        syncNavigation();
        if(!rail.hidden)rail.scrollTop=railScroll;
        if(inRail && rail.hidden)heading.focus({preventScroll:true});
      }
      mobile.addEventListener('change',resize);
      panel.addEventListener('keydown',event=>{
        if (event.key!=='Escape'||event.defaultPrevented||event.isComposing||document.querySelector('.ui-menu')) return;
        event.preventDefault();
        if (find.input.value && !rail.hidden && rail.contains(event.target)) {find.input.value='';find.input.dispatchEvent(new Event('input'));find.input.focus();}
        else if (id && (mobile.matches||parents[id])) goBack();
        else closeSettings();
      });
      function returnToParent(){
        const previous=history.pop();
        const from=id;
        id=previous?.id || (!mobile.matches && parents[id]) || '';
        draw(previous?.scroll,from);
      }
      function goBack(){
        if (id==='providers' && preview.back()) return;
        leave(returnToParent);
      }
      function open(next,fromRail=false){
        if(next===id){locate();return;}
        leave(()=>{
          if (fromRail) {
            railScroll=rail.scrollTop;
            history.length=0;
            if (mobile.matches) history.push({id:'',scroll:railScroll});
          } else history.push({id,scroll:content.scrollTop});
          id=next;
          draw();
        });
      }
      function entry(key,status='',fromRail=false){
        const [label,glyph]=pages[key];
        const account=key==='general';
        const node=el('button','pv-pref-entry');
        node.type='button'; node.dataset.key=key;
        if (fromRail && (find.input.value.trim()?id:parents[id]||id)===key) node.ariaCurrent='page';
        node.onclick=()=>open(key,fromRail);
        if (account || fromRail) node.append(account?ui.createAvatar(profile).root:ui.iconEl(glyph));
        node.append(account?box('pv-pref-identity',el('strong','',profile.displayName),caption(label)):el('span','pv-pref-label',label));
        if (status) node.append(el('span','pv-pref-status',status));
        node.append(ui.iconEl('chevronRight','pv-pref-arrow'));
        return node;
      }
      function renderLinks(){
        const query=find.input.value.trim().toLowerCase();
        const status={appearance:s[getTheme()],models:preview.preferred?.name,workspace:space.name,security:prefs.signedIn?screenText.signedIn:screenText.signedOut};
        links.replaceChildren();
        if (query) {
          const values={general:[profile.displayName],workspace:[space.path],skills:Object.keys(space.skills),
            switcher:spaces.flatMap(item=>[item.name,item.path]),archive:archives};
          const hits=Object.entries(pages).filter(([key,[title,,...fields]])=>{
            if(key==='password' && !prefs.signedIn)return false;
            if(key==='providers' && preview.matches(query).length)return true;
            return [title,...fields,status[key],...(values[key]||[])].some(text=>text?.toLowerCase().includes(query));
          }).map(([key])=>key);
          if (!hits.length) links.append(ui.createEmptyState({title:i18n.ui.noSettings}));
          else links.append(box('pv-pref-group',...hits.map(key=>entry(key,parents[key]?pages[parents[key]][0]:'',true))));
        } else for (const group of groups) links.append(box('pv-pref-group',...group.map(key=>entry(key,status[key],true))));
      }
      function draw(scroll=0,focusKey){
        if (id!=='providers') releaseProviders();
        syncNavigation();
        isDirty=undefined;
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
        if(!focusKey && id)locate();
      }
      function locate(){
        const query=find.input.value.trim().toLowerCase();
        if(!query)return;
        // Index aliases alongside the actual labels, without changing the user's settings.
        const aliases={
          [s.theme]:[labels.theme,s.light,s.dark,s.system], [s.toolDetails]:[labels.toolDetails,s.expanded,s.collapsed],
          [s.provider]:[s.defaultProvider], [galleryText.model]:[s.defaultModel,preview.preferred?.name],
          [i18n.chat.thinking]:[s.defaultThinking,s.modelDefault], [s.reserveTokens]:[labels.reserveTokens],
          [s.displayName]:[profile.displayName], [w.trustPolicy]:[w.trusted,w.blocked],
          [s.transport]:transports.map(([,name])=>name), [s.warmup]:warmups.map(([,name])=>name),
          [sec.duration]:durations.map(([,name])=>name),
        };
        const rows=[...content.querySelectorAll('.ui-row,.pv-pref-entry,.pv-pref-group > .ui-field,.pv-pref-caption')];
        const ranked=rows.map(node=>{
          const title=node.querySelector('.ui-row-label,.ui-field-label,.pv-pref-label')?.textContent || node.textContent;
          const terms=[title,...(aliases[title]||[]),node.innerText].filter(Boolean).map(text=>text.toLowerCase());
          return {node,rank:terms.includes(query)?2:terms.some(text=>text.includes(query))?1:0};
        });
        let target=ranked.sort((a,b)=>b.rank-a.rank).find(item=>item.rank)?.node;
        if(id==='providers') target=preview.searchTarget(query);
        if(target?.matches('.pv-pref-caption')) target=target.nextElementSibling;
        if(target?.matches('.pv-pref-group')) target=target.querySelector('.ui-row,.ui-field') || target;
        if(target && !target.getClientRects().length) target=content.querySelector('.ui-row-switch');
        if(!target) target=content.querySelector('textarea');
        if(!target)return;
        const focusable='button:enabled,input:enabled:not([type=file]),textarea';
        const control=target.matches(focusable)?target:id==='archive'?null:
          [...target.querySelectorAll(focusable)].find(node=>node.innerText.toLowerCase()===query)
          || target.querySelector('[aria-checked=true]') || target.querySelector(focusable);
        if(!control)target.tabIndex=-1;
        (control||target).focus({preventScroll:true});
        target.scrollIntoView({block:'center',container:'nearest'});
      }
      function group(label,...items){
        content.append(settingsPanel(label,items));
      }
      const value=text=>el('span','pv-pref-value',text);
      const location=text=>el('span','pv-pref-value pv-pref-location',text);
      const action=(label,run,variant='')=>button(label,{variant,onClick:run});
      function update(key,val){prefs[key]=val;onChange(prefs,key);renderLinks();}
      // Keep the switch, scroll position and unrelated edits intact when revealing fields.
      function toggle(key,...dependent){
        function reveal(checked){for(const node of dependent)node.hidden=!checked;}
        reveal(prefs[key]);
        return ui.createSwitchRow(s[key],{checked:prefs[key],onChange:next=>{update(key,next);reveal(next);}}).root;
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
          const clear=action(s.removeAvatar,()=>setAvatar(''),'destructive');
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
            if(!name.value.trim())return field.fail(screenText.displayNameRequired);
            if(profile.avatar && profile.avatar!==draft)URL.revokeObjectURL(profile.avatar);
            profile.avatar=draft;
            profile.displayName=name.value=name.value.trim();
            sync();onChange(prefs,'profile');renderLinks();
          }
          isDirty=()=>!submit.disabled;
          name.oninput=sync;
          name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)save();};
          sync();
          content.append(settingsPanel('',[row(s.avatar,[avatar.root,file,action(s.changeAvatar,()=>file.click()),clear]),
            row(s.displayName,field.root)],submit));
        } else if(id==='appearance') {
          group('',choose(s.theme,getTheme(),['system','light','dark'].map(key=>[key,s[key]]),next=>{setTheme(next);renderLinks();},true));
          group('',toggle('greeting'),toggle('showThinking'),choose(s.toolDetails,prefs.toolDetails,[['expanded',s.expanded],['collapsed',s.collapsed]],v=>update('toolDetails',v),true));
        } else if(id==='models') {
          const active=preview.directory.filter(p=>p.connection && p.models.some(m=>m.enabled));
          const model=preview.preferred;
          const provider=active.find(p=>p.models.includes(model));
          const levels=[['auto',s.modelDefault],...(model?levelOptions(model).map(item=>[item.value,item.label]):[])];
          if(!levels.some(([key])=>prefs.thinking===key)) {prefs.thinking='auto';preview.setThinking('auto');}
          group('',entry('providers',screenText.online(preview.directory.filter(p=>p.connection).length)));
          group(screenText.defaults,choose(s.provider,provider?.id||'',[['',catalogText.notSet],...active.map(p=>[p.id,p.name])],key=>{
            preview.setDefault(active.find(p=>p.id===key)?.models.find(m=>m.enabled));refresh();
          }),row(galleryText.model,preview.defaultPicker(refresh)),choose(i18n.chat.thinking,prefs.thinking,levels,v=>{update('thinking',v);preview.setThinking(v);}));
          group('',entry('system'),entry('compress',prefs.autoCompress?screenText.enabled:screenText.disabled));
        } else if(id==='providers') {
          isDirty=preview.hasCredentials;
          original={parent:page.parentNode,next:page.nextSibling};
          content.append(page);
          preview.resetNavigation(find.input.value.trim(),name=>{heading.textContent=name || pages.providers[0];});
        } else if(id==='compress') {
          const budget=settingsPanel(screenText.tokenBudget,[count('reserveTokens',s.reserveTokens,1),count('keepTokens',s.keepTokens,1)]);
          group('',toggle('autoCompress',budget));
          content.append(budget);
        } else if(id==='project'||id==='system') {
          const target=id==='project'?space:prefs,key=id==='project'?'prompt':'system';
          const editor=Object.assign(ui.createTextarea(),{rows:9,value:target[key],ariaLabel:pages[id][0]});
          const submit=action(pr.save,()=>{target[key]=editor.value;returnToParent();},'primary');
          isDirty=()=>editor.value!==target[key];
          submit.disabled=true;
          editor.oninput=()=>{submit.disabled=!isDirty();};
          content.append(settingsPanel('',[editor],submit));
        } else if(id==='workspace') {
          group('',row(w.name,location(space.name)),row(w.directory,location(space.path)),
            choose(w.trustPolicy,space.trust,[['trust',w.trusted],['block',w.blocked]],v=>{space.trust=v;},true));
          group('',entry('switcher'),entry('project'),entry('skills'));
        } else if(id==='switcher') {
          group(i18n.workspace.favorite,...spaces.map(item=>row(item.name,item===space?ui.iconEl('check'):ui.iconEl('chevronRight'),{description:item.path,onClick:()=>leave(()=>{space=item;returnToParent();})})));
          const path=input('');
          const field=ui.createField(path,{label:w.path});
          isDirty=()=>!!path.value.trim();
          const submit=action(w.switch,()=>{
            const dir=path.value.trim();if(!dir)return field.fail(screenText.pathRequired);
            space=spaces.find(item=>item.path===dir) || {name:dir.split(/[\\/]/).filter(Boolean).pop()||dir,path:dir,trust:'block',prompt:'',skills:{}};
            if(!spaces.includes(space))spaces.push(space);
            returnToParent();
          },'primary');
          submit.disabled=true;
          path.oninput=()=>{submit.disabled=!isDirty();};
          content.append(settingsPanel(w.path,[field.root],submit));
        } else if(id==='skills') {
          if(space.trust==='block'||!Object.keys(space.skills).length)content.append(ui.createEmptyState({icon:'plug',title:space.trust==='block'?w.untrusted:w.empty}));
          else group('',...Object.keys(space.skills).map(label=>ui.createSwitchRow(label,{checked:space.skills[label],onChange:v=>{space.skills[label]=v;}}).root));
        } else if(id==='privacy') {
          group('',entry('archive',String(archives.length)),row(s.importChat,ui.iconEl('upload'),{onClick:()=>{
            const file=Object.assign(el('input'),{type:'file',accept:'.json,.jsonl'});
            file.onchange=()=>{const selected=file.files[0];if(!selected)return;
              if(!/\.jsonl?$/i.test(selected.name))return toast(screenText.importType,'error');
              archives.unshift(selected.name);open('archive');};file.click();
          }}));
        } else if(id==='archive') {
          if(!archives.length) content.append(ui.createEmptyState({icon:'archive',title:i18n.history.empty}));
          else group('',...archives.map((name,index)=>row(name,icon('trash',{label:chat.deleteChat+' · '+name,onClick:()=>ui.openConfirmDialog({title:chat.deleteTitle,description:chat.deleteWarning(name),onConfirm:()=>{archives.splice(index,1);refresh();}})}))));
        } else if(id==='security') {
          if(prefs.signedIn){
            group('',choose(sec.duration,prefs.duration,durations,v=>update('duration',v)),
              row(sec.current,value(i18n.security.current)),entry('password'));
            const logout=row(i18n.security.logout,[],{onClick:()=>ui.openConfirmDialog({title:i18n.security.logoutTitle,onConfirm:()=>{prefs.signedIn=false;refresh();}})});
            logout.classList.add('pv-pref-danger');
            group('',logout);
          } else group('',row(i18n.providers.relogin,[],{onClick:()=>{prefs.signedIn=true;refresh();}}));
        } else if(id==='password') {
          const fields=[sec.oldPassword,sec.newPassword,sec.confirm].map(label=>{
            const control=Object.assign(input(''),{type:'password',autocomplete:'off',maxLength:128});
            const field=ui.createField(control,{label,showLabel:true});
            return {control,field};
          });
          isDirty=()=>fields.some(item=>item.control.value);
          const submit=action(pr.save,()=>{
            const [old,next,repeat]=fields;
            if(!old.control.value)return old.field.fail(screenText.currentRequired);
            if(next.control.value.length<8)return next.field.fail(screenText.minPassword);
            if(!/^[!-~]+$/.test(next.control.value))return next.field.fail(screenText.passwordChars);
            if(!repeat.control.value)return repeat.field.fail(screenText.repeatPassword);
            if(next.control.value!==repeat.control.value)return repeat.field.fail(i18n.access.mismatch);
            returnToParent();
          },'primary');
          submit.disabled=true;
          for(const {control} of fields) control.oninput=()=>{submit.disabled=fields.some(item=>!item.control.value);};
          content.append(settingsPanel('',fields.map(item=>item.field.root),submit));
        } else if(id==='advanced') {
          group(s.thinkingBudget,...budgets.map(key=>count(key,levelNames[key])));
          group(s.connection,choose(s.transport,prefs.transport,transports,v=>update('transport',v)),
            choose(s.warmup,prefs.warmup,warmups,v=>update('warmup',v)));
          const retries=[count('retries'),count('retryDelay')];
          group(s.retryTimeout,toggle('autoRetry',...retries),...retries,count('idleTimeout'));
        }
      }
      draw();
    }});
  };
}
