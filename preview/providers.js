// All changes live only in this document. No credentials or network requests.
function providerPreview(page,background,getSelection) {
  const sharedSelection={};
  const selection=()=>getSelection ? getSelection() : sharedSelection;
  function pick(model) {
    const state=selection();
    if (state.model!==model) delete state.level;
    state.model=model;
  }
  const directory = window.previewProviders;
  const authLabels = {apikey:i18n.providers.apiKey, local:catalogText.noKey, oauth:i18n.providers.oauthLabel};
  const authOptions = ['apikey','local'].map(value=>({value,label:authLabels[value]}));
  const examples = {openai:'gpt-4o',anthropic:'claude-opus-4-7',deepseek:'deepseek-v4-pro'};
  for (const [id,modelId] of Object.entries(examples).reverse()) {
    const provider = directory.find(p=>p.id === id);
    if (!provider) continue;
    directory.splice(directory.indexOf(provider),1);
    directory.unshift(provider);
    const model = provider.models.find(m=>m.id === modelId);
    if (model) {
      provider.models.splice(provider.models.indexOf(model),1);
      provider.models.unshift(model);
      model.enabled = id === 'deepseek';
    }
    if (id === 'deepseek') provider.connection = 'apikey';
  }

  let current = directory.find(p=>p.connection) || directory[0];
  let preferred = directory.find(p=>p.id==='deepseek')?.models.find(m=>m.enabled);
  let defaultThinking='auto';
  let cancelLogin, connectionBack, listLimit = 24;
  let query = '', filter = 'all';
  const listeners = [];
  const subscribe = update => { listeners.push(update); update(); };
  function defaultPicker(onSelect) {
    const connected = directory.filter(p=>p.connection);
    const selected = connected.find(p=>p.models.includes(preferred));
    const items = connected.flatMap(p=>p.models.filter(m=>m.enabled)
      .map(model=>({label:p===selected || model.name.toLowerCase().startsWith(p.name.toLowerCase())
        ? model.name : p.name+i18n.ui.separator+model.name,value:JSON.stringify([p.id,model.id]),model})));
    const value = items.find(item=>item.model===preferred)?.value ?? '';
    return ui.createSelect({label:i18n.settings.defaultModel,value,disabled:!items.length,
      options:[{label:catalogText.notSet,value:''},...items],
      onChange(next) {
        preferred = items.find(item=>item.value===next)?.model;
        onSelect?.();
        changed();
        renderDetail();
      }}).root;
  }
  const status = p => p.connection ? i18n.ui.withMeta(i18n.providers.statusOnline, p.connection==='apikey' ? credentialLabel(p) : authLabels[p.connection] ?? p.connection) : i18n.providers.statusOffline;
  const count = p => p.connection ? catalogText.enabledCount(p.models.filter(m=>m.enabled).length, p.models.length) : loginMethods(p);
  const match = (item,q) => (item.name + ' ' + item.id).toLowerCase().includes(q.trim().toLowerCase());
  function matches(q) {
    return directory.flatMap(provider=>{
      if (match(provider,q)) return [{provider}];
      const hit = provider.connection && provider.models.find(m=>match(m,q));
      return hit ? [{provider,hit}] : [];
    });
  }

  const rail = box('provider-rail pv-rail');
  const choices = box('provider-choices');
  const details = box('provider-detail');
  const searchProviders = ui.createSearchInput({placeholder:i18n.providers.searchCatalog,onChange:renderRail});
  const add = button(catalogText.custom,{icon:'plus',onClick:()=>leaveConnection(()=>editProvider())});

  const compact = box('provider-compact pv-provider-compact pv-ledger-nav');
  // Use the layout's container breakpoint, including when embedded in settings.
  const compactLayout = () => getComputedStyle(compact).display === 'flex';
  const workspace = box('provider-workspace pv-split',rail,box('provider-main pv-pane',compact,details));
  let setHeading;
  function syncHeading(){
    setHeading?.(compactLayout() && page.classList.contains('show-models') ? current.name : '');
  }
  const title = page.querySelector('h2');
  const addCompact = customProviderButton(catalogText.custom,()=>editProvider());
  rail.append(box('provider-tools',box('search-slot',searchProviders.root),box('narrow-only',addCompact)),
    choices,box('wide-only stretch',add));
  page.append(box('provider-titlebar',title),workspace);
  const rateLabels = {input:i18n.models.inputPrice,output:i18n.models.outputPrice,cacheRead:i18n.models.cacheRead,cacheWrite:i18n.models.cacheWrite};
  const rateUnit = i18n.models.priceUnit;
  const protocolOptions = [
    ['openai-completions','completions'],['openai-responses','responses'],['anthropic-messages','messages'],
    ['google-generative-ai','googleGemini'],['mistral-conversations','mistral'],['azure-openai-responses','azure'],
    ['bedrock-converse-stream','bedrock'],['google-vertex','vertex'],
  ].map(([value,key])=>({value,label:i18n.providers[key]}));
  const protocolLabel = p=>protocolOptions.find(item=>item.value===p.protocol)?.label || p.protocol;
  let lastSearch;
  function renderRail() {
    const q = searchProviders.input.value.trim();
    const list = matches(q);
    const y = q===lastSearch ? choices.scrollTop : 0;
    lastSearch=q;
    choices.replaceChildren();
    for (const connected of [true,false]) {
      const group = list.filter(({provider})=>!!provider.connection === connected);
      if (!group.length) continue;
      choices.append(el('span','t-label group-heading',(connected ? i18n.providers.statusOnline : i18n.providers.statusOffline) + i18n.ui.separator + group.length));
      for (const {provider:p,hit} of group) {
        choices.append(directoryItem({id:p.id,name:p.name,detail:hit?.name || count(p),
          onClick:()=>leaveConnection(()=>selectProvider(p,hit ? q : '')),selected:p === current,drilldown:true}));
      }
    }
    if (!list.length) choices.append(ui.createEmptyState({title:catalogText.noResults}));
    choices.scrollTop = y;
  }

  let directoryScroll = 0;
  function hasCredentials() {
    return !!cancelLogin && [...details.querySelectorAll('.connection-flow input')].some(input=>input.value);
  }
  async function leaveConnection(proceed) {
    if (!hasCredentials() || await confirmDiscard(i18n.chat.discardTitle)) proceed();
  }
  function backToProviders() {
    if (cancelLogin) { cancelLogin(); details.replaceChildren(); ledger=undefined; }
    page.classList.remove('show-models');
    syncHeading();
    choices.scrollTop = directoryScroll;
    const item = choices.querySelector('[aria-current]');
    (item || searchProviders.input).focus({preventScroll:true});
    item?.scrollIntoView({block:'nearest',container:'nearest'});
  }

  function connectionButton(p) {
    return button(i18n.providers.manageConnection,{onClick:()=>openConnection(p)});
  }

  let manageAction, addModelAction;
  function renderCompact(p) {
    const back = icon('chevronLeft',{label:catalogText.backToProviders,onClick:backToProviders});
    const heading = box('provider-name',...(setHeading?[]:[el('h3','t-heading',p.name)]),caption(status(p)));
    const manage = button(i18n.chat.manage,{variant:'ghost',icon:'settings',onClick:()=>openConnection(p)});
    manage.ariaLabel=i18n.providers.manageConnection;
    manageAction=manage;
    compact.replaceChildren(back,brandIcon(p.id,'large'),heading,manage);
  }

  function selectProvider(p,q='') {
    if (rail.clientWidth) directoryScroll = choices.scrollTop;
    listLimit = 24;
    current = p;
    query = q;
    filter = 'all';
    page.classList.add('show-models');
    syncHeading();
    renderRail();
    renderDetail();
    if (compact.clientWidth) {
      page.scrollIntoView({block:'start'});
      const first=compact.firstElementChild;
      (first.clientWidth?first:details.querySelector('input,button'))?.focus({preventScroll:true});
    } else {
      details.querySelector('input,button')?.focus({preventScroll:true});
    }
  }
  // Search may reveal an action, but never opens an editor or changes credentials.
  function searchTarget(text) {
    const hit=matches(text)[0];
    if (hit) return choices.querySelector('.pv-drilldown');
    const includes=(...labels)=>labels.some(label=>label.toLowerCase().includes(text));
    const {providers,models,custom}=i18n;
    if (text===i18n.settings.provider) return searchProviders.input;
    if (includes(catalogText.custom,custom.protocol,custom.endpoint,providers.headers,providers.authMethod)) {
      return compactLayout()?addCompact:add;
    }
    const model=includes(providers.addModel,models.id,models.maxOutput,catalogText.contextLimit,catalogText.price);
    if (model || includes(providers.manageConnection,providers.apiKey,screenText.authorization)) {
      const eligible=p=>p.connection && (!model || p.protocol);
      const provider=eligible(current)?current:directory.find(eligible);
      if (provider) {
        if (provider!==current || !details.clientWidth) selectProvider(provider);
        const action=model?addModelAction:manageAction;
        if (action) return action;
      }
    }
    return searchProviders.input;
  }
  function revealProvider() {
    choices.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',container:'nearest'});
  }
  function show(p,q='',connect=false) {
    searchProviders.input.value = '';
    searchProviders.input.dispatchEvent(new Event('input'));
    if (p) selectProvider(p,q);
    else {
      if (cancelLogin) renderDetail();
      page.classList.remove('show-models');
    }
    page.scrollIntoView({block:'start'});
    if (!page.closest('.pv-preferences') && location.hash !== '#' + page.id) location.hash = page.id;
    revealProvider();
    if (connect && p?.connection) openConnection(p);
  }
  function changed() {
    renderRail();
    listeners.forEach(update=>update());
  }
  // Insert connection preview

  let ledger;
  function renderDetail() {
    cancelLogin?.();
    const p = current;
    if (!p.connection) return openConnection(p);
    const mobile = compactLayout();
    ledger = mobile;
    renderCompact(p);
    const badge = statusBadge(status(p));
    const info = box('provider-heading',brandIcon(p.id, 'large'),el('h3','t-heading',p.name),badge);
    const actions = line();
    const manage=connectionButton(p);
    if (!mobile) manageAction=manage;
    actions.append(manage);
    const header = box('provider-between provider-overview',info,actions);
    details.replaceChildren(header);

    const search = ui.createSearchInput({
      label:catalogText.searchModels, placeholder:mobile ? i18n.chat.searchModels : catalogText.searchModels,
      value:query,onChange:value=>{query=value; renderList();},
    });
    const filterNames = {all:i18n.providers.allModels, enabled:i18n.providers.connectedModels,
      image:i18n.settings.image, reasoning:catalogText.supportsThinking, manual:i18n.providers.manualModel};
    const filters = Object.entries(filterNames).map(([value,label])=>({label,value}));
    function setFilter(value) {
      filter = value;
      category.setValue(value);
      filterButton.setAttribute('aria-pressed',String(value !== 'all'));
      renderList();
    }
    const category = ui.createSelect({label:catalogText.filter,value:filter,options:filters,onChange:setFilter});
    const filterButton = icon('sliders',{label:catalogText.filter,onClick:event=>{
      ui.openPopoverMenu({trigger:event.currentTarget,value:filter,groups:[{items:filters}],onSelect:item=>setFilter(item.value)});
    }});
    filterButton.setAttribute('aria-pressed',String(filter !== 'all'));
    const toolbar = box('provider-tools model-toolbar',box('search-slot',search.root),box('wide-only',category.root),box('narrow-only',filterButton));
    addModelAction=undefined;
    if (mobile) {
      toolbar.classList.add('pv-ledger-tools','ledger-tools');
      toolbar.replaceChildren(filteredSearch(search,filterButton));
      if (p.protocol) {
        const create = button(catalogText.addShort,{icon:'plus',onClick:()=>editModel(p)});
        create.ariaLabel=i18n.providers.addModel;
        addModelAction=create;
      }
    } else if (p.protocol) addModelAction=button(i18n.providers.addModel,{icon:'plus',compactIcon:true,onClick:()=>editModel(p)});
    if(addModelAction) toolbar.append(addModelAction);
    const totals = caption(count(p));
    const activeFilter = button(filterNames[filter],{icon:'close',variant:'ghost',onClick:()=>setFilter('all')});
    const legend = box('provider-between model-legend',box('totals-slot',totals),box('filter-slot',activeFilter));
    const unit = caption(rateUnit);
    const list = box('model-list');
    if (mobile) {
      list.classList.add('ledger-results');
      legend.classList.add('pv-ledger-meta');
      legend.append(unit);
    }
    details.append(toolbar,legend,list);
    function renderList(keepPosition=false) {
      if (!keepPosition) listLimit = 24;
      const y = list.scrollTop;
      const result = p.models.filter(m=>match(m,query) && ({
        all:true, enabled:m.enabled, image:m.image, reasoning:m.thinking, manual:m.manual,
      })[filter]);
      totals.textContent = count(p) + (query || filter !== 'all' ? catalogText.matchCount(result.length) : '');
      legend.classList.toggle('filtered',filter !== 'all');
      activeFilter.setLabel(i18n.ui.withMeta(filterNames[filter],String(result.length)));
      list.replaceChildren();
      if (!result.length) {
        list.append(ui.createEmptyState({title:p.models.length ? i18n.providers.noMatches : i18n.providers.noModels}));
      }
      const visible = result.slice(0,listLimit);
      unit.hidden = !visible.some(hasModelPrice);
      for (const m of visible) {
        const enabled = !!m.enabled;
        const toggle = ui.createSwitch({label:catalogText.enable(m.name),checked:enabled,onChange:next=>{
          const apply = () => {
            if (!next && preferred === m) preferred = undefined;
            if (!next && selection().model === m) pick(undefined);
            m.enabled = next;
            changed();
            renderList(true);
            const switches = list.querySelectorAll('input[role=switch]');
            (switches[Math.min(result.indexOf(m),switches.length-1)] || search.input).focus({preventScroll:true});
          };
          if (!next && preferred === m) {
            toggle.input.checked = true;
            ui.openConfirmDialog({title:catalogText.disable(m.name),description:catalogText.clearDefault,onConfirm:apply});
          } else apply();
        }});
        const controls = [];
        if (m.manual) controls.push(icon('edit',{label:catalogText.edit(m.name),onClick:()=>editModel(p,m)}));
        controls.push(toggle.root);
        const levels = m.thinking ? levelOptions(m).map(item=>item.label).join(i18n.ui.listSeparator) || catalogText.providerDefined : catalogText.unsupported;
        if (mobile) {
          const context = tokenLimit(catalogText.context,m.contextWindow);
          const abilities = capabilitiesFor(m).map(key=>capabilityTypes[key][1]);
          const open = () => ui.openModal({title:m.name,background,canClose:async()=>true,render(body,close){
            const info = box('pv-phone-sheet');
            const field = (label,value) => box('pv-phone-fact',el('span','t-body',label),el('span','t-value',value));
            const max = tokenLimit(i18n.models.maxOutput,m.maxTokens);
            if(m.id!==m.name) info.append(el('code','pv-phone-id',m.id));
            info.append(field(i18n.models.capabilities,abilities.join(i18n.ui.listSeparator)),
              field(context.label,context.hint),field(max.label,max.hint),field(i18n.chat.thinking,levels),
              ...(hasModelPrice(m) ? [el('h3','t-section',i18n.models.pricing)] : []),
              ...Object.entries(rateLabels).map(([key,label])=>field(label,String(m.cost?.[key] ?? i18n.ui.missing))));
            const actions = box('pv-phone-actions');
            const apply = change => { change(); close(); changed(); renderList(true); };
            if (enabled) actions.append(
              button(selection().model===m ? catalogText.current : catalogText.useForChat,{variant:'primary',disabled:selection().model===m,onClick:()=>apply(()=>{pick(m);})}),
              button(preferred===m ? catalogText.unsetDefault : catalogText.setDefault,{onClick:()=>apply(()=>{preferred=preferred===m ? undefined : m;})}));
            if (m.manual) actions.append(button(catalogText.editModel,{variant:'ghost',onClick:()=>{close();editModel(p,m);}}));
            body.classList.add('pv-action-panel');
            body.append(info,actions);
          }});
          const item = modelLedger({
            name:m.name,toggle:toggle.root,open,features:capabilitiesFor(m).map(capabilityIcon),
            states:[m.manual && i18n.providers.manualModel,preferred===m && catalogText.defaultShort,selection().model===m && catalogText.current].filter(Boolean),
            limits:[context,tokenLimit(i18n.models.maxOutput,m.maxTokens)],
            rates:Object.entries(rateLabels).map(([key,label])=>({label,value:String(m.cost?.[key] ?? i18n.ui.missing)})),
          });
          item.dataset.modelId=m.id;
          list.append(item);
          continue;
        }
        const badges = m.manual ? [i18n.providers.manualModel] : [];
        const actions = [];
        if (enabled) {
          const use = button(selection().model === m ? catalogText.current : catalogText.useForChat,{disabled:selection().model===m,onClick:()=>{
            pick(m);
            changed();
            renderList(true);
          }});
          const save = button(preferred === m ? catalogText.unsetDefault : catalogText.setDefault,{variant:'ghost',onClick:()=>{
            preferred = preferred === m ? undefined : m;
            changed();
            renderList(true);
          }});
          actions.push(use,save);
        }
        const record = summaryCard({
          title:m.name, identifier:m.id, badges, controls, actions,
          features:capabilitiesFor(m).map(key=>capabilityIcon(key)),
          limits:[tokenLimit(catalogText.context,m.contextWindow),tokenLimit(i18n.models.maxOutput,m.maxTokens)],
          detail:{label:i18n.chat.thinking,value:levels}, unit:hasModelPrice(m) ? {label:catalogText.price,value:rateUnit} : null,
          rates:Object.entries(rateLabels).map(([key,label])=>({label,value:String(m.cost?.[key] ?? i18n.ui.missing)})),
        });
        record.dataset.modelId = m.id;
        list.append(record);
      }
      if (result.length>listLimit) list.append(button(catalogText.loadMore(result.length-listLimit),{onClick:()=>{
        listLimit += 24;
        renderList(true);
      }}));
      list.scrollTop = keepPosition ? y : 0;
    }
    renderList(true);
  }

  function tokenLimit(label,value) {
    const short = value >= 1_000_000 ? Number((value / 1_000_000).toFixed(2)) + 'M'
      : value >= 1000 ? Number((value / 1000).toFixed(1)) + 'K' : String(value);
    return {label,value:short,hint:value.toLocaleString('en-US') + ' Token'};
  }

  function showDirectory(q='') {
    ui.openModal({title:i18n.custom.addProvider,background,canClose:async()=>true,render(body,close) {
      const results = box('provider-picker');
      const search = ui.createSearchInput({placeholder:i18n.providers.searchCatalog,value:q,onChange:render});
      const custom = button(catalogText.custom,{variant:'primary',icon:'plus',onClick:()=>{
        close();
        editProvider();
      }});
      function render(value) {
        const list = matches(value);
        results.replaceChildren();
        for (const {provider:p,hit} of list) {
          const detail = [hit?.name,status(p),count(p)].filter(Boolean).join(i18n.ui.separator);
          results.append(directoryItem({id:p.id,name:p.name,detail,onClick:()=>{
            close();
            show(p,hit ? value : '');
          }}));
        }
        if (!list.length) results.append(ui.createEmptyState({title:catalogText.noResults}));
      }
      body.append(box('provider-tools',box('search-slot',search.root),custom),results);
      render(q);
      search.input.focus();
    }});
  }

  function field(label,value='',placeholder='',inputMode='text') {
    const control = Object.assign(input(placeholder,String(value)),{inputMode,ariaLabel:label});
    const field = ui.createField(control,{label,showLabel:true});
    return {...field,label,control,value:()=>control.value.trim()};
  }
  function modelForm(parent,provider,model,prefill=false) {
    const id = field(i18n.models.id,model?.id ?? (prefill && query && !/\s/.test(query) && provider && !provider.models.some(m=>match(m,query)) ? query : ''));
    const name = field(i18n.settings.displayName,model?.name,i18n.models.nameHint);
    const context = field(catalogText.contextLimit,model?.contextWindow ?? 128000,'','numeric');
    const output = field(i18n.models.maxOutput,model?.maxTokens ?? 8192,'','numeric');
    const image = ui.createSwitchRow(i18n.models.imageInput,{checked:model?.image});
    const thinking = ui.createSwitchRow(catalogText.supportsThinking,{checked:model?.thinking});
    const rates = Object.entries(rateLabels).map(([key,label])=>[key,field(label,model?.cost?.[key] ?? '','','decimal')]);
    parent.append(box('pv-model-fields',fieldGrid([id.root,name.root]),
      fieldGrid([context.root,output.root]),fieldGrid([image.root,thinking.root]),
      box('pv-model-prices',el('h4','t-section',i18n.models.pricing),
        fieldGrid(rates.map(([,field])=>field.root),true))));
    return (batch=[]) => {
      if (batch.some(item=>item.id===id.value())) return id.fail(catalogText.duplicateModel);
      if (!id.value()) return id.fail(i18n.models.idRequired);
      if (/\s/.test(id.value())) return id.fail(catalogText.idWhitespace);
      if (provider?.models.some(m=>m!==model && m.id === id.value())) return id.fail(i18n.models.duplicateId);
      for (const f of [context,output]) {
        if (!/^\d+$/.test(f.value()) || !Number.isSafeInteger(Number(f.value())) || Number(f.value())<=0) return f.fail(i18n.models.positiveInteger);
      }
      const cost = {};
      for (const [key,f] of rates) {
        if (!f.value()) continue;
        if (!/^(?:\d+\.?\d*|\.\d+)$/.test(f.value()) || !Number.isFinite(Number(f.value()))) return f.fail(i18n.models.nonNegativeNumber);
        cost[key] = Number(f.value());
      }
      return {id:id.value(),name:name.value() || id.value(),manual:true,image:image.input.checked,
        thinking:thinking.input.checked,levels:[],cost,contextWindow:Number(context.value()),maxTokens:Number(output.value())};
    };
  }

  function editorModal(title,render) {
    let dirty = false;
    const mark = ()=>{ dirty = true; };
    ui.openModal({title,background,canClose:async()=>!dirty || confirmDiscard(i18n.chat.discardTitle),render(body,close,cancel) {
      body.classList.add('pv-editor','pv-action-panel');
      const fields=box('pv-editor-fields');
      body.append(fields);
      body.addEventListener('input',mark);
      const actions=render(fields,close,cancel,mark);
      body.append(actions);
    }});
  }

  function modelBatch(body,p,mark) {
    const entries = new Map();
    const list = box('stack pv-model-batch');
    const add = button(i18n.providers.addModel,{icon:'plus',onClick(){ append(); mark(); }});
    function update() {
      add.disabled = entries.size >= 100;
      let index = 1;
      for (const {title,remove} of entries.values()) {
        title.textContent = entries.size===1 ? i18n.models.info : i18n.models.numberedModel(index++);
        title.parentElement.hidden = entries.size === 1 && !!p;
        remove.hidden = entries.size === 1;
      }
    }
    function append() {
      const title = el('h4','t-heading');
      const remove = icon('trash',{label:i18n.models.removeModel,variant:'destructive',onClick(){
        entries.delete(section);
        section.remove();
        update();
        mark();
        add.focus();
      }});
      const section = box('stack pv-model-block',box('provider-between',title,remove));
      const read = modelForm(section,p,undefined,!entries.size);
      entries.set(section,{title,remove,read});
      list.append(section);
      update();
      if (entries.size>1) section.querySelector('input').focus();
    }
    append();
    body.append(list,line(add));
    return ()=>{
      const models = [];
      for (const {read} of entries.values()) {
        const model = read(models);
        if (!model) return;
        models.push(model);
      }
      return models;
    };
  }

  function editProvider(provider,reconnect=false) {
    editorModal(reconnect ? i18n.login.reconnect : provider ? catalogText.editProvider : catalogText.custom,(body,close,cancel,mark)=>{
      const name = field(i18n.custom.providerName,provider?.name);
      const endpoint = field(i18n.custom.endpoint,provider?.endpoint,'','url');
      let protocol = provider?.protocol || protocolOptions[0].value;
      let auth = provider?.auth || 'apikey';
      const config = fieldSection(catalogText.connection);
      const key = secretField(i18n.providers.apiKey);
      const keyArea = box('stack');
      const warning = ui.createStatus('');
      const connect = !provider || reconnect || !!provider.connection;
      const moved = ()=>provider && (endpoint.value()!==provider.endpoint || protocol!==provider.protocol);
      const keep = ()=>provider?.connection && !moved() && auth===provider.auth;
      const headers = box('stack provider-headers');
      const headerList = box('stack provider-headers');
      let replace = false;
      const entries = new Map();
      const add = button(i18n.providers.addRow,{icon:'plus',onClick(){
        const name = field(i18n.workspace.name);
        const value = secretField(i18n.providers.headerValue);
        const remove = icon('trash',{label:i18n.providers.removeHeader,variant:'destructive',onClick(){
          entries.delete(item);
          item.remove();
          add.disabled = false;
          mark();
          add.focus();
        }});
        const item = ui.createKeyValueRow(name.root,value.root,remove);
        entries.set(item,{name,value});
        headerList.append(item);
        mark();
        add.disabled = entries.size>=32;
        name.control.focus();
      }});
      const prev = provider?.headers || [];
      const replaceSwitch = ui.createSwitchRow(catalogText.replaceHeaders,{checked:false,description:prev.join(i18n.ui.separator),
        onChange:v=>{replace=v; mark(); sync();}});
      function sync() {
        const keepHeaders = prev.length && !moved();
        const needsKey = auth==='apikey';
        key.control.placeholder = keep() ? i18n.providers.configuredKey : '';
        keyArea.replaceChildren(...(connect && needsKey ? [key.root] : []));
        const reset = [];
        if (needsKey && provider?.auth === 'apikey') reset.push(catalogText.key);
        if (prev.length) reset.push(catalogText.headers);
        warning.textContent = connect && moved() && reset.length
          ? catalogText.resetCredentials(reset) : '';
        const editable = !keepHeaders || replace;
        headers.replaceChildren(...(editable ? [line(add)] : []),
          ...(keepHeaders ? [replaceSwitch.root] : []),...(editable ? [headerList] : []));
      }
      endpoint.control.addEventListener('input',sync);
      config.append(name.root,
        row(i18n.custom.protocol,ui.createSelect({label:i18n.custom.protocol,options:protocolOptions,
          value:protocol,onChange:v=>{protocol=v;mark();sync();}}).root),
        endpoint.root,warning,
        row(i18n.providers.authMethod,ui.createSegmented({label:i18n.providers.authMethod,options:authOptions,value:auth,
          onChange:v=>{auth=v;mark();sync();}}).root),keyArea,
        ...(connect ? [headers] : []));
      sync();
      body.append(config);
      const read = !provider && modelBatch(body,null,mark);
      const submit = button(reconnect ? i18n.login.reconnect : provider ? i18n.prompts.save : catalogText.saveConnect,{variant:'primary',onClick:()=>{
        if (!name.value()) return name.fail(i18n.custom.nameRequired);
        if (directory.some(p=>p!==provider && p.name.toLowerCase()===name.value().toLowerCase())) return name.fail(catalogText.duplicateProvider);
        const url = URL.canParse(endpoint.value()) && new URL(endpoint.value());
        if (!url || !['http:','https:'].includes(url.protocol)) return endpoint.fail(i18n.custom.invalidEndpoint);
        if (url.username || url.password) return endpoint.fail(catalogText.endpointCredentials);
        if (url.search || url.hash) return endpoint.fail(catalogText.endpointQuery);
        if (auth==='apikey' && connect && !keep() && !key.value()) return key.fail(catalogText.missingKey);
        const names = [];
        if (prev.length && !replace && !moved()) names.push(...prev);
        else for (const {name,value} of entries.values()) {
          if (!/^[!#$%&'*+.^_|~\w-]+$/.test(name.value())) return name.fail(catalogText.invalidHeader);
          if (names.some(n=>n.toLowerCase()===name.value().toLowerCase())) return name.fail(catalogText.duplicateHeader);
          if (!value.value()) return value.fail(i18n.providers.valueRequired);
          names.push(name.value());
        }
        const models = read && read();
        if (read && !models) return;
        const p = provider || {custom:true,id:'custom-'+crypto.randomUUID(),supports:[],models};
        Object.assign(p,{name:name.value(),endpoint:endpoint.value(),protocol,auth,headers:names,connection:connect ? auth : ''});
        if (!provider) directory.unshift(p);
        close();
        show(p);
        changed();
      }});
      const remove = provider && button(i18n.custom.deleteProvider,{variant:'destructive',onClick:()=>ui.openConfirmDialog({
        title:i18n.custom.deleteTitle(provider.name),description:catalogText.removeProvider(provider.models.length, provider.models.includes(preferred)),onConfirm() {
          if (provider.models.includes(preferred)) preferred = undefined;
          if (provider.models.includes(selection().model)) pick(undefined);
          directory.splice(directory.indexOf(provider),1);
          close();
          show(directory[0]);
          changed();
        }})});
      (reconnect && auth==='apikey' ? key.control : name.control).focus();
      return ui.createActionBar({left:remove,right:[cancel,submit],wrap:true});
    });
  }

  function editModel(p,m) {
    editorModal((m ? catalogText.editModel : i18n.providers.addModel)+i18n.ui.separator+p.name,(body,close,cancel,mark)=>{
      const read = m ? modelForm(body,p,m) : modelBatch(body,p,mark);
      const submit = button(i18n.prompts.save,{variant:'primary',onClick:()=>{
        const values = read();
        if (!values) return;
        if (m) Object.assign(m,values);
        else p.models.unshift(...values);
        close();
        if (!m || !match(m,query)) query = '';
        if (!m || (filter==='image' && !m.image) || (filter==='reasoning' && !m.thinking)) filter = 'all';
        listLimit = Math.max(24,m ? p.models.indexOf(m)+1 : values.length);
        changed();
        renderDetail();
        const target = m || values[0];
        const record = [...details.querySelectorAll('[data-model-id]')].find(node=>node.dataset.modelId===target.id);
        record?.scrollIntoView({block:'nearest',container:'nearest'});
      }});
      const remove = m && button(catalogText.deleteModel,{variant:'destructive',onClick:()=>ui.openConfirmDialog({
        title:catalogText.removeModel(p.name, m.name),description:preferred===m ? catalogText.defaultRemoved : '',onConfirm() {
          if (preferred===m) preferred = undefined;
          if (selection().model===m) pick(undefined);
          p.models.splice(p.models.indexOf(m),1);
          close();
          selectProvider(p);
          changed();
        }})});
      body.querySelector('input').focus();
      return ui.createActionBar({left:remove,right:[cancel,submit],wrap:true});
    });
  }

  function bindComposer(control) {
    function refresh() {
      const groups = directory.filter(p=>p.connection).map(p=>({label:p.name,
        items:p.models.filter(m=>m.enabled).map(model=>({providerId:p.id,model,label:model.name,value:JSON.stringify([p.id,model.id])})),
      })).filter(g=>g.items.length);
      const items = groups.flatMap(group=>group.items);
      const state=selection();
      if (state.model && !items.some(item=>item.model===state.model)) pick(undefined);
      const choice = items.find(item=>item.model===(state.model ?? preferred));
      control.setModel({groups:items.length ? groups : undefined,choice,label:choice?.label ||
        (items.length ? i18n.chat.selectModel : directory.some(p=>p.connection) ? catalogText.enableModels : catalogText.connectProvider),
        onChange:next=>{pick(next.model); changed(); renderDetail();}});
      const levels = [{value:'auto',label:i18n.chat.auto},...(choice ? levelOptions(choice.model) : [])];
      function display(current) {
        control.setThinking({items:levels,current,unconfigured:!choice,onChange:next=>{
          state.level=next.value;
          display(next);
        }});
      }
      display(levels.find(v=>v.value===(state.level ?? defaultThinking)) || levels[0]);
    }
    subscribe(refresh);
    return ()=>listeners.splice(listeners.indexOf(refresh),1);
  }

  renderRail();
  renderDetail();
  new ResizeObserver(([entry])=>{
    if (!entry.contentRect.width) return;
    syncHeading();
    if (cancelLogin) return;
    if (!current.connection) {
      if(!compactLayout()) renderDetail();
      return;
    }
    if (ledger===compactLayout()) return;
    const y=details.querySelector('.model-list')?.scrollTop || 0;
    renderDetail();
    details.querySelector('.model-list').scrollTop=y;
  }).observe(page);
  watchLayout(workspace,root=>{
    if (root.scrollWidth>root.clientWidth || details.scrollWidth>details.clientWidth) return 'Provider workspace exceeds the available width';
    for (const record of root.querySelectorAll('[data-model-id]')) {
      if ((record.matches('.pv-ledger') ? record.querySelectorAll('.pv-ledger-cell').length!==6 : record.querySelectorAll('.pv-card-rate').length!==4) || record.scrollWidth>record.clientWidth) return 'Check the card width and four pricing fields';
    }
  });
  return {directory,page,show,showDirectory,editProvider,defaultPicker,subscribe,bindComposer,matches,status,count,searchTarget,
    get preferred(){return directory.some(p=>p.connection && p.models.includes(preferred)) ? preferred : undefined;},
    setThinking(value){defaultThinking=value;changed();},
    setDefault(model){preferred=model;changed();renderDetail();},
    hasCredentials,
    back(){
      if (connectionBack && details.clientWidth) connectionBack();
      else if (compact.clientWidth) leaveConnection(backToProviders);
      else return false;
      return true;
    },
    resetNavigation(search='',onTitle){
      setHeading=onTitle;
      workspace.classList.toggle('pv-embedded',!!setHeading);
      page.classList.remove('show-models');
      const first=search && matches(search)[0];
      if(first)current=first.provider;
      else current=directory.find(p=>p.connection && p.models.includes(preferred)) || directory.find(p=>p.connection) || directory[0];
      query=first?.hit ? search : '';
      filter='all';listLimit=24;
      searchProviders.input.value=first ? search : '';
      searchProviders.input.dispatchEvent(new Event('input'));
      choices.scrollTop=0;
      renderDetail();
    }};
}
