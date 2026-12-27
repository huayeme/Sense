// All changes live only in this document. No credentials or network requests.
section('forms-preview','服务商与模型','settings');
const preview = (() => {
  const page = chapter;
  const directory = window.previewProviders;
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
    if (id === 'deepseek') provider.connection = 'API Key';
  }

  let current = directory[0];
  let preferred = directory.find(p=>p.id==='deepseek')?.models.find(m=>m.enabled), picked;
  let cancelLogin, listLimit = 24;
  let query = '', filter = '全部模型';
  const listeners = [];
  const subscribe = update => { listeners.push(update); update(); };
  function defaultPicker() {
    const items = directory.filter(p=>p.connection).flatMap(p=>p.models.filter(m=>m.enabled)
      .map(model=>({label:p.name+' · '+model.name,value:JSON.stringify([p.id,model.id]),model})));
    const value = items.find(item=>item.model===preferred)?.value ?? '';
    return ui.createSelect({label:'默认模型',value,disabled:!items.length,
      options:[{label:'未设置',value:''},...items],
      onChange(next) {
        preferred = items.find(item=>item.value===next)?.model;
        changed();
        renderDetail();
      }}).root;
  }
  const status = p => p.connection ? '已连接 · ' + p.connection : '未连接';
  const count = p => p.connection ? '已启用 ' + p.models.filter(m=>m.enabled).length + ' / ' + p.models.length : loginMethods(p);
  const match = (item,q) => (item.name + ' ' + item.id).toLowerCase().includes(q.trim().toLowerCase());
  function matches(q) {
    return directory.flatMap(provider=>{
      if (match(provider,q)) return [{provider}];
      const hit = provider.connection && provider.models.find(m=>match(m,q));
      return hit ? [{provider,hit}] : [];
    });
  }

  const rail = box('provider-rail');
  const choices = box('provider-choices');
  const details = box('provider-detail');
  const searchProviders = ui.createSearchInput({placeholder:'搜索服务商或模型',onChange:renderRail});
  const add = button('自定义服务商',{icon:'plus',onClick:()=>editProvider()});
  rail.append(searchProviders.root,choices,add);
  const compact = box('provider-compact');
  const workspace = box('provider-workspace',rail,box('provider-main',compact,details));
  const title = page.querySelector('h2');
  title.className = 't-title';
  const addCompact = button('自定义服务商',{icon:'plus',variant:'ghost',onClick:()=>editProvider()});
  page.append(box('provider-titlebar',title,addCompact),workspace);
  const rateLabels = {input:'输入',output:'输出',cacheRead:'缓存读取',cacheWrite:'缓存写入'};
  const rateUnit = '美元 / 1M Tokens';
  const protocols = ['openai-completions','openai-responses','anthropic-messages','google-generative-ai',
    'mistral-conversations','azure-openai-responses','bedrock-converse-stream','google-vertex'];

  function providerItem(p,detail,onClick,selected=false) {
    const item = ui.createSearchItem({title:p.name,detail,onClick});
    item.prepend(ui.providerIcon(p.id));
    item.title = p.name;
    if (selected) item.setAttribute('aria-current','true');
    return item;
  }

  function renderRail() {
    const q = searchProviders.input.value;
    const list = matches(q);
    const y = choices.scrollTop;
    choices.replaceChildren();
    for (const connected of [true,false]) {
      const group = list.filter(({provider})=>!!provider.connection === connected);
      if (!group.length) continue;
      choices.append(el('span','t-label',(connected ? '已连接' : '未连接') + ' · ' + group.length));
      for (const {provider:p,hit} of group) {
        const item = providerItem(p,hit?.name || count(p),()=>selectProvider(p,hit ? q : ''),p === current);
        item.append(ui.iconEl('chevronRight','provider-next'));
        choices.append(item);
      }
    }
    if (!list.length) choices.append(ui.createEmptyState({title:'未找到服务商或模型'}));
    choices.scrollTop = y;
  }

  let directoryScroll = 0;
  function backToProviders() {
    page.classList.remove('show-models');
    choices.scrollTop = directoryScroll;
    const item = choices.querySelector('[aria-current]');
    (item || searchProviders.input).focus({preventScroll:true});
    item?.scrollIntoView({block:'nearest',container:'nearest'});
  }

  function connectionButton(p) {
    return button('管理连接',{onClick:()=>openConnection(p)});
  }

  function renderCompact(p) {
    const back = icon('arrowLeft',{label:'返回服务商列表',onClick:backToProviders});
    const heading = box('provider-name',el('h3','t-heading',p.name),caption(status(p)));
    compact.replaceChildren(back,ui.providerIcon(p.id),heading,connectionButton(p));
  }

  function selectProvider(p,q='') {
    if (rail.clientWidth) directoryScroll = choices.scrollTop;
    listLimit = 24;
    current = p;
    query = q;
    filter = '全部模型';
    page.classList.add('show-models');
    renderRail();
    renderDetail();
    if (compact.clientWidth) {
      page.scrollIntoView({block:'start'});
      compact.firstElementChild.focus({preventScroll:true});
    } else {
      details.querySelector('input,button')?.focus({preventScroll:true});
    }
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
    if (location.hash !== '#forms-preview') location.hash = 'forms-preview';
    revealProvider();
    if (connect && p?.connection) openConnection(p);
  }
  function changed() {
    renderRail();
    listeners.forEach(update=>update());
  }
  // Insert connection preview

  function renderDetail() {
    cancelLogin?.();
    const p = current;
    if (!p.connection) return openConnection(p);
    renderCompact(p);
    const badge = box('ui-status',el('span','ui-dot'),status(p));
    const info = box('provider-heading',ui.providerIcon(p.id),el('h3','t-heading',p.name),badge);
    const actions = line();
    actions.append(connectionButton(p));
    const header = box('provider-between provider-overview',info,actions);
    details.replaceChildren(header);
    if (p.custom) details.append(box('provider-between',caption(p.protocol+' · '+p.endpoint),
      button('编辑服务商',{variant:'ghost',onClick:()=>editProvider(p)})));

    const search = ui.createSearchInput({placeholder:'搜索模型名称或 ID',value:query,onChange:value=>{query=value; renderList();}});
    const filters = options(['全部模型','已启用','图片','支持思考','手动添加']);
    function setFilter(value) {
      filter = value;
      category.setValue(value);
      filterButton.setAttribute('aria-pressed',String(value !== '全部模型'));
      renderList();
    }
    const category = ui.createSelect({label:'筛选模型',value:filter,options:filters,onChange:setFilter});
    const filterButton = icon('sliders',{label:'筛选模型',onClick:event=>{
      ui.openPopoverMenu({trigger:event.currentTarget,value:filter,groups:[{items:filters}],onSelect:item=>setFilter(item.value)});
    }});
    filterButton.classList.add('model-filter');
    filterButton.setAttribute('aria-pressed',String(filter !== '全部模型'));
    const toolbar = box('provider-tools model-toolbar',search.root,category.root,filterButton);
    if (p.protocol) toolbar.append(button('添加模型',{icon:'plus',onClick:()=>editModel(p)}));
    if (!p.protocol) details.append(caption(p.id === 'typesafe' ? '此服务商只提供分类器，暂无对话模型。' : '追加模型需要接口地址和协议，请添加自定义服务商。'));
    const totals = caption(count(p));
    const activeFilter = button(filter,{icon:'close',variant:'ghost',onClick:()=>setFilter('全部模型')});
    const legend = box('provider-between model-legend',totals,activeFilter);
    const list = box('model-list');
    details.append(toolbar,legend,list);
    function renderList(keepPosition=false) {
      if (!keepPosition) listLimit = 24;
      const y = list.scrollTop;
      const result = p.models.filter(m=>match(m,query) && ({
        '全部模型':true,'已启用':m.enabled,'图片':m.image,'支持思考':m.thinking,'手动添加':m.manual,
      })[filter]);
      totals.textContent = count(p) + (query || filter !== '全部模型' ? ' · 匹配 ' + result.length : '');
      legend.classList.toggle('filtered',filter !== '全部模型');
      activeFilter.setLabel(filter+' · '+result.length);
      list.replaceChildren();
      if (!result.length) {
        list.append(ui.createEmptyState({title:!p.models.length ? '暂无对话模型' : '没有符合条件的模型',
          subtitle:!p.protocol ? '可添加自定义服务商。' : '试试其他名称或调整筛选条件。'}));
      }
      for (const m of result.slice(0,listLimit)) {
        const enabled = !!m.enabled;
        const toggle = ui.createSwitch({label:'启用 ' + m.name,checked:enabled,onChange:next=>{
          const apply = () => {
            if (!next && preferred === m) preferred = undefined;
            if (!next && picked === m) picked = undefined;
            m.enabled = next;
            changed();
            renderList(true);
            const switches = list.querySelectorAll('input[role=switch]');
            (switches[Math.min(result.indexOf(m),switches.length-1)] || search.input).focus({preventScroll:true});
          };
          if (!next && preferred === m) {
            toggle.input.checked = true;
            ui.openConfirmDialog({title:'停用默认模型？',description:m.name + ' 将从对话选择器中移除，同时清除默认模型。',onConfirm:apply});
          } else apply();
        }});
        const name = box('model-identity',el('strong','t-body',m.name));
        if (m.id !== m.name) name.append(el('code','model-id',m.id));
        if (m.manual) name.append(el('span','ui-badge','手动添加'));
        const controls = line();
        if (m.manual) controls.append(icon('edit',{label:'编辑 '+m.name,onClick:()=>editModel(p,m)}));
        controls.append(toggle.root);
        const identity = box('provider-between',name,controls);
        const capabilities = box('model-capabilities',...capabilitiesFor(m).map(key=>capabilityIcon(key)));
        const specs = box('model-specs',capabilities,
          tokenLimit('上下文',m.contextWindow),tokenLimit('最大输出',m.maxTokens));
        const levels = m.thinking ? levelOptions(m).map(item=>item.label).join('、') || '由服务商决定' : '不支持';
        const prices = box('model-prices',...Object.entries(rateLabels).map(([key,label])=>
          fact('model-rate',label,String(m.cost[key] ?? '—'))));
        const reasoning = fact('model-thinking','思考等级',levels);
        const pricing = box('model-pricing',fact('model-unit','单价',rateUnit),prices);
        const record = box('model-record',identity);
        record.dataset.modelId = m.id;
        if (enabled) {
          const use = button(picked === m ? '当前对话使用中' : '用于当前对话',{disabled:picked===m,onClick:()=>{
            picked = m;
            changed();
            renderList(true);
            toast('已用于当前对话 · '+m.name,'success');
          }});
          const save = button(preferred === m ? '取消默认' : '设为默认',{variant:'ghost',onClick:()=>{
            preferred = preferred === m ? undefined : m;
            changed();
            renderList(true);
            toast(preferred ? '已设为默认模型 · '+m.name : '已取消默认模型','success');
          }});
          if (preferred === m) name.append(el('span','ui-badge','默认'));
          record.append(line(use,save));
        }
        record.append(specs,reasoning,pricing);
        list.append(record);
      }
      if (result.length>listLimit) list.append(button('加载更多模型（剩余 '+(result.length-listLimit)+'）',{onClick:()=>{
        listLimit += 24;
        renderList(true);
      }}));
      list.scrollTop = keepPosition ? y : 0;
    }
    renderList(true);
  }

  function fact(style,label,value) {
    return box(style,el('span','t-label',label),el('span','t-value',value));
  }

  function tokenLimit(label,value) {
    const short = value >= 1_000_000 ? Number((value / 1_000_000).toFixed(2)) + 'M'
      : value >= 1000 ? Number((value / 1000).toFixed(1)) + 'K' : String(value);
    const limit = fact('model-limit',label,short);
    limit.title = value.toLocaleString('en-US') + ' Tokens';
    return limit;
  }

  function showDirectory(q='') {
    ui.openModal({title:'添加服务商',background,canClose:async()=>true,render(body,close) {
      const results = box('provider-picker');
      const search = ui.createSearchInput({placeholder:'搜索服务商或模型',value:q,onChange:render});
      const custom = button('自定义服务商',{variant:'primary',icon:'plus',onClick:()=>{
        close();
        editProvider();
      }});
      function render(value) {
        const list = matches(value);
        results.replaceChildren();
        for (const {provider:p,hit} of list) {
          const detail = [hit?.name,status(p),count(p)].filter(Boolean).join(' · ');
          results.append(providerItem(p,detail,()=>{
            close();
            show(p,hit ? value : '');
          }));
        }
        if (!list.length) results.append(ui.createEmptyState({title:'未找到匹配项',subtitle:'可以添加自定义服务商。'}));
      }
      body.append(box('provider-tools',search.root,custom),results);
      render(q);
      search.input.focus();
    }});
  }

  function field(label,value='',placeholder='',inputMode='text') {
    const control = Object.assign(input(placeholder,String(value)),{inputMode,ariaLabel:label});
    const field = ui.createField(control,{label,showLabel:true});
    return {...field,control,value:()=>control.value.trim()};
  }
  function modelForm(parent,provider,model,prefill=false) {
    const id = field('模型 ID',model?.id ?? (prefill && query && !/\s/.test(query) && provider && !provider.models.some(m=>match(m,query)) ? query : ''),'服务商提供的模型 ID');
    const name = field('显示名称',model?.name,'留空使用模型 ID');
    const context = field('上下文上限',model?.contextWindow ?? 128000,'','numeric');
    const output = field('最大输出',model?.maxTokens ?? 8192,'','numeric');
    const image = ui.createSwitchRow('图片',{checked:model?.image});
    const thinking = ui.createSwitchRow('支持思考',{checked:model?.thinking});
    const rates = Object.entries(rateLabels).map(([key,label])=>[key,field(label,model?.cost?.[key] ?? '','未提供','decimal')]);
    parent.append(box('model-fields',id.root,name.root,context.root,output.root),
      box('model-fields',image.root,thinking.root),el('span','t-label','基础单价 · '+rateUnit),
      box('model-fees',...rates.map(([,field])=>field.root)));
    return (batch=[]) => {
      if (batch.some(item=>item.id===id.value())) return id.fail('同批次已有此模型');
      if (!id.value() || /\s/.test(id.value())) return id.fail('模型 ID 必填，不能包含空格');
      if (provider?.models.some(m=>m!==model && m.id === id.value())) return id.fail('该服务商已有此模型');
      for (const f of [context,output]) {
        if (!Number.isSafeInteger(Number(f.value())) || Number(f.value())<=0) return f.fail('请输入正整数');
      }
      const cost = {};
      for (const [key,f] of rates) {
        if (!f.value()) continue;
        if (!Number.isFinite(Number(f.value())) || Number(f.value())<0) return f.fail('请输入非负数');
        cost[key] = Number(f.value());
      }
      return {id:id.value(),name:name.value() || id.value(),manual:true,image:image.input.checked,
        thinking:thinking.input.checked,levels:[],cost,contextWindow:Number(context.value()),maxTokens:Number(output.value())};
    };
  }

  function editorModal(title,render) {
    let dirty = false;
    const mark = ()=>{ dirty = true; };
    ui.openModal({title,background,canClose:async()=>!dirty || new Promise(resolve=>ui.openConfirmDialog({
      title:'放弃未保存的更改？',onConfirm:()=>resolve(true),onCancel:()=>resolve(false),
    })),render(body,close,cancel) {
      body.addEventListener('input',mark);
      render(body,close,cancel,mark);
    }});
  }

  function modelBatch(body,p,mark) {
    const entries = new Map();
    const list = box('stack');
    const add = button('再添加一个模型',{icon:'plus',onClick(){ append(); mark(); }});
    function update() {
      add.disabled = entries.size >= 100;
      let index = 1;
      for (const {title,remove} of entries.values()) {
        title.textContent = '模型 '+index++;
        remove.hidden = entries.size === 1;
      }
    }
    function append() {
      const title = el('h4','t-heading');
      const remove = icon('trash',{label:'移除此模型',variant:'destructive',onClick(){
        entries.delete(section);
        section.remove();
        update();
        mark();
        add.focus();
      }});
      const section = box('stack',box('provider-between',title,remove));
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
    editorModal(reconnect ? '重新连接' : provider ? '编辑服务商' : '自定义服务商',(body,close,cancel,mark)=>{
      const name = field('服务商名称',provider?.name);
      const endpoint = field('接口地址',provider?.endpoint,'','url');
      let protocol = provider?.protocol || protocols[0];
      let auth = provider?.auth || 'API Key';
      const config = ui.createFormSection('连接信息');
      const labels = ['OpenAI Completions','OpenAI Responses','Anthropic Messages','Google Generative AI',
        'Mistral Conversations','Azure OpenAI Responses','Bedrock Converse Stream','Google Vertex'];
      const key = secretField('API Key');
      const keyArea = box('stack');
      const warning = ui.createStatus('');
      const connect = !provider || reconnect || !!provider.connection;
      const moved = ()=>provider && (endpoint.value()!==provider.endpoint || protocol!==provider.protocol);
      const keep = ()=>provider?.connection && !moved() && auth===provider.auth;
      const headers = box('stack provider-headers');
      const headerList = box('stack provider-headers');
      let replace = false;
      const entries = new Map();
      const add = button('添加请求头',{icon:'plus',onClick(){
        const name = field('名称');
        const value = secretField('值');
        const remove = icon('trash',{label:'移除请求头',variant:'destructive',onClick(){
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
      const replaceSwitch = ui.createSwitchRow('替换已有请求头',{checked:false,description:prev.join(' · '),
        onChange:v=>{replace=v; mark(); sync();}});
      function sync() {
        const keepHeaders = prev.length && !moved();
        const needsKey = auth==='API Key';
        key.control.placeholder = keep() ? '留空保留原密钥' : '';
        keyArea.replaceChildren(...(connect && needsKey ? [key.root] : []));
        warning.textContent = moved() ? '接口地址或协议已更改，请重新填写密钥和请求头。' : '';
        const editable = !keepHeaders || replace;
        headers.replaceChildren(box('provider-between',el('span','t-label','自定义请求头'),...(editable ? [add] : [])),
          ...(keepHeaders ? [replaceSwitch.root] : []),...(editable ? [headerList] : []));
      }
      endpoint.control.addEventListener('input',sync);
      config.classList.add('provider-config');
      config.append(name.root,
        row('接口协议',ui.createSelect({label:'接口协议',options:protocols.map((value,i)=>({value,label:labels[i]})),
          value:protocol,onChange:v=>{protocol=v;mark();sync();}}).root),
        endpoint.root,warning,
        row('认证方式',ui.createSegmented({label:'认证方式',options:options(['API Key','无需密钥']),value:auth,
          onChange:v=>{auth=v;mark();sync();}}).root),keyArea,
        ...(connect ? [headers] : []));
      sync();
      body.append(config);
      const read = !provider && modelBatch(body,null,mark);
      const submit = button(reconnect ? '重新连接' : provider ? '保存' : '保存并连接',{variant:'primary',onClick:()=>{
        if (!name.value()) return name.fail('请填写服务商名称');
        if (directory.some(p=>p!==provider && p.name.toLowerCase()===name.value().toLowerCase())) return name.fail('服务商名称已存在');
        const url = URL.canParse(endpoint.value()) && new URL(endpoint.value());
        if (!url || !['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
          return endpoint.fail('请填写有效的 HTTP 或 HTTPS 接口地址，不含凭证、查询参数或片段');
        if (auth==='API Key' && connect && !keep() && !key.value()) return key.fail('请填写密钥或选择无需密钥');
        const names = [];
        if (prev.length && !replace && !moved()) names.push(...prev);
        else for (const {name,value} of entries.values()) {
          if (!/^[!#$%&'*+.^_|~\w-]+$/.test(name.value())) return name.fail('请填写有效的请求头名称');
          if (names.some(n=>n.toLowerCase()===name.value().toLowerCase())) return name.fail('名称重复');
          if (!value.value()) return value.fail('请填写请求头值');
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
        toast(connect ? '已连接 · '+p.name : '配置已保存，尚未连接','success');
      }});
      const remove = provider && button('删除服务商',{variant:'destructive',onClick:()=>ui.openConfirmDialog({
        title:'删除 '+provider.name+'？',description:'将移除该服务商和 '+provider.models.length+' 个模型。'+
          (provider.models.includes(preferred) ? '默认模型将清除。' : ''),onConfirm() {
          if (provider.models.includes(preferred)) preferred = undefined;
          if (provider.models.includes(picked)) picked = undefined;
          directory.splice(directory.indexOf(provider),1);
          close();
          show(directory[0]);
          changed();
        }})});
      body.append(ui.createActionBar({left:remove,right:[cancel,submit],wrap:true}));
      (reconnect && auth==='API Key' ? key.control : name.control).focus();
    });
  }

  function editModel(p,m) {
    editorModal((m ? '编辑模型' : '添加模型')+' · '+p.name,(body,close,cancel,mark)=>{
      const section = ui.createFormSection('模型信息',{subtitle:'沿用 '+p.name+' 的连接 · '+p.protocol});
      body.append(section);
      const read = m ? modelForm(section,p,m) : modelBatch(body,p,mark);
      const submit = button('保存',{variant:'primary',onClick:()=>{
        const values = read();
        if (!values) return;
        if (m) Object.assign(m,values);
        else p.models.unshift(...values);
        close();
        if (!m || !match(m,query)) query = '';
        if (!m || (filter==='图片' && !m.image) || (filter==='支持思考' && !m.thinking)) filter = '全部模型';
        listLimit = Math.max(24,m ? p.models.indexOf(m)+1 : values.length);
        changed();
        renderDetail();
        const target = m || values[0];
        const record = [...details.querySelectorAll('.model-record')].find(node=>node.dataset.modelId===target.id);
        record?.scrollIntoView({block:'nearest',container:'nearest'});
        toast(m ? '模型已更新' : '已添加 '+values.length+' 个模型','success');
      }});
      const remove = m && button('删除模型',{variant:'destructive',onClick:()=>ui.openConfirmDialog({
        title:'删除 '+m.name+'？',description:'从 '+p.name+' 移除此模型。'+(preferred===m ? '默认模型将清除。' : ''),onConfirm() {
          if (preferred===m) preferred = undefined;
          if (picked===m) picked = undefined;
          p.models.splice(p.models.indexOf(m),1);
          close();
          selectProvider(p);
          changed();
        }})});
      body.append(ui.createActionBar({left:remove,right:[cancel,submit],wrap:true}));
      body.querySelector('input').focus();
    });
  }

  function bindComposer(control) {
    let level='auto';
    subscribe(()=>{
      const groups = directory.filter(p=>p.connection).map(p=>({label:p.name,
        items:p.models.filter(m=>m.enabled).map(model=>({providerId:p.id,model,label:model.name,value:JSON.stringify([p.id,model.id])})),
      })).filter(g=>g.items.length);
      const items = groups.flatMap(group=>group.items);
      const choice = items.find(item=>item.model===(picked ?? preferred));
      function choose(item) {
        control.setModel({groups:items.length ? groups : undefined,choice:item,label:item?.label ||
          (items.length ? '选择模型' : directory.some(p=>p.connection) ? '启用模型' : '连接服务商'),
          onChange:next=>{picked=next.model; level='auto'; changed(); renderDetail();}});
        const levels = [{value:'auto',label:i18n.settings.modelDefault},...(item ? levelOptions(item.model) : [])];
        function think(current) {
          level=current.value;
          control.setThinking({items:levels,current,unconfigured:!item,onChange:think});
        }
        think(levels.find(v=>v.value===level) || levels[0]);
      }
      choose(choice);
    });
  }

  renderRail();
  renderDetail();
  watchLayout(workspace,root=>{
    if (root.scrollWidth>root.clientWidth || details.scrollWidth>details.clientWidth) return '服务商与模型超出可用宽度';
    for (const record of root.querySelectorAll('.model-record')) {
      if (record.querySelectorAll('.model-rate').length!==4 || record.scrollWidth>record.clientWidth) return '请检查模型参数与四项单价';
    }
  });
  return {directory,show,showDirectory,editProvider,defaultPicker,subscribe,bindComposer,matches,status,count};
})();
