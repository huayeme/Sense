import React, {useState} from 'react'
import {createRoot} from 'react-dom/client'
import * as U from '../../source/interface/ui.ts'
import {i18n} from '../../source/interface/i18n/index.ts'
import './preview.css'

const options = ['简体中文','English','日本語'].map(label=>({label,value:label}))
const choices = ['全部','收藏','归档'].map(label=>({label,value:label}))
const items = [{value:'a',label:'界面偏好',content:'选择语言、主题和阅读字号。'},{value:'b',label:'快捷键',content:'使用 Ctrl + K 快速搜索。'}]
function Row({children}){return <div className="row">{children}</div>}
function Pair({values,value,change}){return <div className="pair">{Object.entries(values).map(([id,label])=><button key={id} aria-pressed={id===value} onClick={()=>change(id)}>{label}</button>)}</div>}
const copyLabels={copyLabel:'复制',copiedLabel:'已复制',failedLabel:'复制失败'}
const notes=[
  {title:'界面设计规范',detail:'对齐、留白与控件状态',group:'收藏'},
  {title:'移动端设计草稿',detail:'设置页与导航',group:'归档'},
  {title:'工作区笔记',detail:'整理本周待办',group:'收藏'},
]
const menuGroups=[
  {id:'notes',label:'笔记',items:notes.map(({title})=>({value:title,label:title}))},
  {id:'settings',label:'设置',items:items.map(({label})=>({value:label,label}))},
]
function FieldsDemo(){
  const [fields,setFields]=useState([{id:1,name:'工作区笔记'},{id:2,name:'阅读清单'}])
  const next=React.useRef(3)
  return <U.RepeatableFields items={fields} title={(n,total)=>total===1?'收藏夹':`收藏夹 ${n}`} addLabel="添加收藏夹" removeLabel="移除"
    onAdd={()=>setFields([...fields,{id:next.current++,name:''}])} onRemove={item=>setFields(fields.filter(field=>field!==item))}>
    {(item,ref)=><U.Input ref={ref} aria-label="收藏夹名称" placeholder="输入名称" defaultValue={item.name}/>}
  </U.RepeatableFields>
}
function EditorDemo(){
  const [text,setText]=useState('把这周的讨论整理成一份会议纪要。')
  const [draft,setDraft]=useState(null)
  if(draft===null)return <U.Row justify="between"><U.Text>{text}</U.Text><U.Button icon="edit" aria-label="编辑提问" onClick={()=>setDraft(text)}/></U.Row>
  return <U.InlineEditor label="提问" originalValue={text} value={draft} onValueChange={setDraft} saveLabel="确认" cancelLabel="取消" onCancel={()=>setDraft(null)} onSave={value=>{setText(value);setDraft(null)}}/>
}
function FilterDemo(){
  const [query,setQuery]=useState('')
  const [group,setGroup]=useState('全部')
  const results=notes.filter(note=>(group==='全部'||note.group===group)&&note.title.includes(query.trim()))
  return <U.Stack>
    <U.FilterBar search={<U.SearchField aria-label="搜索笔记" clearLabel="清空" placeholder="搜索笔记" value={query} onValueChange={setQuery}/>}
      filter={{'aria-label':'笔记范围',options:choices,value:group,onValueChange:setGroup}}
      actions={<U.Button onClick={()=>{setQuery('');setGroup('全部')}}>重置</U.Button>}/>
    {results.length?results.map(note=><U.Row key={note.title} justify="between"><U.Text>{note.title}</U.Text><U.Badge>{note.group}</U.Badge></U.Row>):<U.EmptyState title="没有匹配的笔记"/>}
  </U.Stack>
}
function SelectionDemo(){
  const [selected,setSelected]=useState([notes[0]])
  const notify=U.useToast()
  function apply(label){
    notify({title:`已${label} ${selected.length} 项`,type:'success'})
    setSelected([])
  }
  return <U.Stack>
    {notes.map(note=><U.SelectionRow key={note.title} label={note.title} meta={note.group} checked={selected.includes(note)}
      onCheckedChange={checked=>setSelected(checked?[...selected,note]:selected.filter(item=>item!==note))}/>)}
    <U.Separator/>
    <U.BatchActionBar visibleCount={notes.length} selectedCount={selected.length} selectAllLabel="全选" selectionLabel={n=>`已选 ${n} 项`}
      onSelectAll={checked=>setSelected(checked?notes:[])} actions={['收藏','归档'].map(label=>({id:label,label,onClick:()=>apply(label)}))}/>
  </U.Stack>
}
function AttachmentDemo(){
  const [files,setFiles]=useState([{id:'logo',name:'Sense.svg',previewUrl:'/sense.svg'},{id:'notes',name:'会议纪要.md',sizeLabel:'12 KB'}])
  const next=React.useRef(1)
  return <U.AttachmentBar label="附件" items={files} addLabel="添加示例附件" removeLabel={name=>`移除 ${name}`}
    onAdd={()=>{const id=String(next.current++);setFiles([...files,{id,name:`笔记 ${id}.txt`,sizeLabel:'4 KB'}])}}
    onRemove={id=>setFiles(files.filter(item=>item.id!==id))}/>
}
function RetryDemo(){
  const [state,setState]=useState('failed')
  if(state==='ready')return <U.Row justify="between"><U.Status tone="success">已连接</U.Status><U.Button onClick={()=>setState('failed')}>重置</U.Button></U.Row>
  return <U.RetryState message="暂时无法连接到工作区" retryLabel="重试" loading={state==='loading'} onRetry={()=>{setState('loading');setTimeout(()=>setState('ready'),800)}}/>
}
const settingsGroups=[
  [{id:'profile',label:'个人资料',icon:'user',keywords:['名称','头像']}],
  [{id:'appearance',label:'外观',icon:'palette',keywords:['主题','浅色','深色']},{id:'reading',label:'阅读偏好',icon:'sliders',keywords:['工具','思考']}],
  [{id:'workspace',label:'工作区',icon:'folder',keywords:['路径']}],
]
const sampleModels=[
  {id:'atlas-pro',name:'Atlas Pro',enabled:true,image:true,thinking:true,contextWindow:128000,maxTokens:32000,cost:{input:2.5,output:10,cacheRead:0.25,cacheWrite:3}},
  {id:'atlas-mini',name:'Atlas Mini',enabled:false,image:true,thinking:false,contextWindow:64000,maxTokens:8192,cost:{input:0.2,output:0.8,cacheRead:0}},
  {id:'orbit-reason',name:'Orbit Reason',enabled:true,image:false,thinking:true,contextWindow:1000000,maxTokens:64000,cost:{input:1,output:4,cacheRead:0.1,cacheWrite:1.2}},
]
function editValue(model){
  const {name,id,contextWindow,maxTokens,image,thinking,cost}=model
  return {name,id,contextWindow:String(contextWindow),maxTokens:String(maxTokens),image,thinking,
    cost:Object.fromEntries(Object.entries(cost).map(([key,value])=>[key,String(value)]))}
}
function useOrganismSamples(theme,setTheme){
  const formId=React.useId()
  const [page,setPage]=useState('appearance')
  const [provider,setProvider]=useState('studio')
  const [models,setModels]=useState(()=>sampleModels.map(model=>({...model,key:model.id})))
  const [selectedKey,setSelectedKey]=useState(null)
  const selected=models.find(model=>model.key===selectedKey)
  const returnFocus=React.useRef(null)
  const [draft,setDraft]=useState(null)
  const [error,setError]=useState('')
  const providers=[
    {id:'studio',name:'Studio',connected:true,detail:`已启用 ${models.filter(m=>m.enabled).length} / ${models.length}`,models},
    {id:'openai',name:'OpenAI',connected:false,detail:'API 密钥'},
    {id:'anthropic',name:'Anthropic',connected:false,detail:'账号登录 · API 密钥'},
  ]
  const toggle=(id,enabled)=>setModels(list=>list.map(model=>model.id===id?{...model,enabled}:model))
  function showDetail(model,focusTarget){
    returnFocus.current=focusTarget
    setSelectedKey(model.key)
  }
  function finishEdit(){
    setDraft(null)
    setError('')
  }
  function save(value){
    const id=value.id.trim()
    if(id!==selected.id&&models.some(model=>model.id===id))return setError(i18n.models.duplicateId)
    const cost=Object.entries(value.cost).filter(([,amount])=>amount.trim())
    if(![value.contextWindow,value.maxTokens].every(n=>Number.isSafeInteger(+n)&&+n>0))return setError('请输入正整数容量')
    if(cost.some(([,n])=>!Number.isFinite(+n)||+n<0))return setError('单价应为非负数')
    const updated={...selected,...value,id,contextWindow:+value.contextWindow,maxTokens:+value.maxTokens,
      cost:Object.fromEntries(cost.map(([key,n])=>[key,+n]))}
    setModels(models.map(model=>model.id===selected.id?updated:model))
    finishEdit()
  }
  const modelPanel=<U.Panel open={!!selected} title={draft?i18n.models.edit:i18n.models.detail}
    closeLabel={draft?undefined:i18n.ui.close} onClose={draft?finishEdit:()=>setSelectedKey(null)} returnFocus={returnFocus.current}
    footer={draft?<U.Stack>
      {error&&<U.Status tone="error">{error}</U.Status>}
      <U.FormActions submit={{form:formId,label:i18n.prompts.save,disabled:!draft.id.trim()}}
        cancel={{label:i18n.chat.cancel,onClick:finishEdit}}/>
    </U.Stack>:<U.Stack gap="lg">
      <U.Separator/>
      <U.Row justify="end"><U.Button variant="primary" onClick={()=>setDraft(editValue(selected))}>{i18n.custom.edit}</U.Button></U.Row>
    </U.Stack>}>
    {draft?<U.ModelEditForm id={formId} value={draft} onValueChange={value=>{setDraft(value);setError('')}} onSave={save}/>
      :selected&&<U.ModelDetail model={selected}/>}
  </U.Panel>
  const panel={
    profile:<U.FormSection title="账户"><U.Row><U.Avatar name="林舟" size="lg"/><U.Text>林舟</U.Text></U.Row><U.Input label="显示名称" defaultValue="林舟"/></U.FormSection>,
    appearance:<U.FormSection title="界面偏好"><U.SettingRow label="主题模式"><U.SegmentedControl aria-label="主题模式" options={[{value:'light',label:'浅色'},{value:'dark',label:'深色'}]} value={theme} onValueChange={setTheme}/></U.SettingRow><U.SettingRow label="显示问候语" compact><U.Switch aria-label="显示问候语" defaultChecked/></U.SettingRow></U.FormSection>,
    reading:<U.FormSection title="消息展示"><U.SettingRow label="显示思考过程" compact><U.Switch aria-label="显示思考过程"/></U.SettingRow><U.Select label="工具执行详情" options={['展开','折叠'].map(label=>({label,value:label}))} defaultValue="折叠"/></U.FormSection>,
    workspace:<U.FormSection title="当前工作区"><U.Input label="名称" defaultValue="Studio"/><U.CopyableText {...copyLabels} label="目录" text="workspace/studio"/></U.FormSection>,
  }
  return [
    ['SettingsNavigation','设置导航',<U.SettingsNavigation groups={settingsGroups} current={page} onSelect={setPage}/>],
    ['SettingsPanel','设置面板',<U.SettingsPanel title={settingsGroups.flat().find(entry=>entry.id===page).label}>{panel[page]}</U.SettingsPanel>],
    ['ProviderDirectory','服务商目录',<U.ProviderDirectory providers={providers} current={provider} onSelect={setProvider}/>],
    ['ModelCard','模型卡片',<U.ModelCard model={models[0]} onEnabledChange={enabled=>toggle(models[0].id,enabled)} onOpen={()=>showDetail(models[0])}/>],
    ['ModelList · ModelDetail · ModelEditForm','模型列表、详情与编辑',<>
      <U.ModelList models={models} onEnabledChange={toggle} onOpen={showDetail}/>
      {modelPanel}
    </>,true],
  ]
}
function Library({theme,platform,setTheme,setPlatform}){
  const [open,setOpen]=useState(false)
  const [preview,setPreview]=useState(false)
  const [hasKey,setHasKey]=useState(true)
  const [quoted,setQuoted]=useState(true)
  const [checked,setChecked]=useState(true)
  const [nav,setNav]=useState('外观')
  const [folder,setFolder]=useState('工作区笔记')
  const [menuValue,setMenuValue]=useState(notes[0].title)
  const [keywords,setKeywords]=useState('设计 笔记')
  const [active,setActive]=useState(location.hash.slice(1)||'actions')
  const notify=U.useToast()
  const done=(title='已保存')=>notify({title,type:'success'})
  const organisms=useOrganismSamples(theme,setTheme)
  const groups=[
    ['actions','基础交互',[
      ['Button','按钮',<><Row><U.Button variant="primary" icon="plus" onClick={()=>done('已新建')}>新建</U.Button><U.Button onClick={()=>done()}>保存</U.Button><U.Button variant="ghost">取消</U.Button><U.Button variant="destructive" icon="trash" onClick={()=>setOpen(true)}>删除</U.Button><U.Button variant="danger" onClick={()=>setOpen(true)}>确认删除</U.Button></Row><Row><U.Button icon="search" aria-label="搜索"/><U.Button icon="send" variant="primary" aria-label="发送"/><U.Button icon="moreHorizontal" variant="ghost" aria-label="更多"/><U.Button disabled>不可用</U.Button><U.Button loading>保存中</U.Button></Row></>,true],
      ['Toggle','切换按钮',<Row><U.Toggle icon="star" label="收藏" defaultPressed/><U.Toggle icon="pin" label="置顶"/><U.Toggle icon="bookmark" aria-label="书签"/></Row>],
      ['Switch','开关',<Row><U.Switch label="自动保存" defaultChecked/><U.Switch label="通知"/><U.Switch label="同步" disabled/></Row>],
      ['Link','链接',<Row><U.Link href="#fields">查看输入控件</U.Link><U.Link href="#float">查看浮层</U.Link></Row>],
    ]],
    ['fields','表单输入',[
      ['Input','单行输入',<><U.Input label="名称" placeholder="输入名称"/><U.Input label="邮箱" type="email" defaultValue="hello@" error="请输入完整的邮箱地址"/></>],
      ['Textarea','多行输入',<U.Textarea label="备注" placeholder="写下你的想法…" description="仅自己可见"/>],
      ['Select','下拉选择',<U.Select label="语言" options={options} defaultValue="简体中文"/>],
      ['Checkbox','复选框',<Row><U.Checkbox label="文本" defaultChecked/><U.Checkbox label="图片"/><U.Checkbox label="全部" indeterminate/><U.Checkbox label="视频" disabled/></Row>],
      ['Slider','滑块',<U.Slider label="音量" defaultValue={60}/>],
      ['FileInput','文件选择',<U.FileInput label="附件" multiple/>],
      ['DatePicker','日期选择',<U.DatePicker label="日期" defaultValue="2026-12-31"/>],
      ['TimePicker','时间选择',<U.TimePicker label="时间" defaultValue="09:30"/>],
      ['ColorPicker','颜色选择',<U.ColorPicker label="强调色" defaultValue="#005792"/>],
    ]],
    ['media','图形媒体',[
      ['Icon','图标',<Row>{['layers','sidebar','newChat','search','star','paperclip','image','globe','send','chat'].map(name=><U.Icon key={name} name={name}/>)}</Row>],
      ['ProviderIcon','服务商图标',<Row>{['openai','anthropic','google','deepseek','github-copilot','mistral'].map(provider=><U.ProviderIcon key={provider} provider={provider} size="lg" label={provider}/>)}</Row>],
      ['Avatar','头像',<Row>{['sm','md','lg','xl'].map((size,i)=><U.Avatar name={['乔','Alice','林','Sense'][i]} size={size} key={size}/>)}</Row>],
      ['Image','图片',<U.Image src="/sense.svg" alt="Sense"/>],
    ]],
    ['feedback','状态反馈',[
      ['Badge','徽标',<Row>{['neutral','accent','info','success','warning','danger'].map((tone,i)=><U.Badge tone={tone} key={tone}>{['默认','12','提示','完成','注意','失败'][i]}</U.Badge>)}</Row>],
      ['Status','状态提示',<><U.Status>等待连接</U.Status><U.Status tone="success">连接成功</U.Status><U.Status tone="warning">即将到期</U.Status><U.Status tone="error">连接失败，请重试</U.Status></>],
      ['Spinner','加载',<Row>{['sm','md','lg'].map(size=><U.Spinner key={size} size={size} aria-label="加载中"/>)}</Row>],
      ['Skeleton','骨架',<><Row><U.Skeleton variant="avatar"/><div style={{flex:1}}><U.Skeleton/></div></Row><U.Skeleton variant="control"/></>],
      ['Progress','进度条',<U.Progress label="正在下载" value={68}/>],
      ['Meter','度量条',<U.Meter label="已用空间" value={42}/>],
    ]],
    ['structure','布局结构',[
      ['Stack','纵向排列',<U.Stack gap="xs"><U.Text variant="label">阅读偏好</U.Text><U.Text variant="secondary">为当前工作区设置显示方式。</U.Text><U.Switch label="自动换行" defaultChecked/></U.Stack>],
      ['Row','横向排列',<U.Row justify="between" wrap><U.Row><U.Icon name="folder"/><U.Text>工作区</U.Text></U.Row><U.Badge tone="accent">12 条笔记</U.Badge></U.Row>],
      ['Grid','网格布局',<U.Grid columns={2} gap="md">{['输入','输出','缓存读取','缓存写入'].map((label,i)=><U.Input key={label} label={label} defaultValue={['1.20','3.00','0.30','0.90'][i]}/>)}</U.Grid>,true],
      ['Separator','分割线',<><U.Text>最近使用</U.Text><U.Separator/><U.Text>全部项目</U.Text></>],
      ['ScrollArea','滚动区域',<div style={{height:108}}><U.ScrollArea aria-label="滚动示例">{Array.from({length:12},(_,i)=><p key={i}>第 {i+1} 条记录 · 工作区笔记</p>)}</U.ScrollArea></div>],
      ['Collapsible','独立折叠',<U.Collapsible label="查看详情" defaultOpen>点击标题，可以展开或收起这里的内容。</U.Collapsible>,true],
      ['OrderedList','有序列表',<U.OrderedList><li>选择文件</li><li>确认上传</li></U.OrderedList>],
      ['UnorderedList','无序列表',<U.UnorderedList><li>会议纪要</li><li>设计草稿</li></U.UnorderedList>],
    ]],
    ['type','文本排版',[
      ['Text','普通文本',<>{['body','label','secondary','caption'].map((variant,i)=><U.Text key={variant} variant={variant}>{['正文 · 从一个想法开始。','标签 · 项目名称','辅助文字 · 保存后生效','附注 · 昨天 18:20'][i]}</U.Text>)}</>],
      ['Heading','标题',<>{['display','heading','title','subtitle'].map((variant,i)=><U.Heading level={i+1} variant={variant} key={variant}>{['展示标题','页面标题','分区标题','小标题'][i]}</U.Heading>)}</>],
      ['ReadOnlyText','只读文本',<U.ReadOnlyText>workspace / sense / notes</U.ReadOnlyText>],
      ['Code','行内代码',<div>使用 <U.Code>const name = 'Sense'</U.Code> 声明变量。</div>],
      ['Pre','预格式文本',<U.Pre>{'function add(a, b) {\n  return a + b;\n}'}</U.Pre>],
      ['Kbd','键盘按键',<Row><U.Kbd>⌘</U.Kbd> + <U.Kbd>K</U.Kbd><U.Kbd>Enter</U.Kbd></Row>],
      ['Mark','高亮',<div>找到 3 条与 <U.Mark>设计</U.Mark> 有关的笔记。</div>],
      ['Time','时间文本',<U.Time dateTime="2026-12-31T09:30">2026 年 12 月 31 日 09:30</U.Time>],
      ['Blockquote','块引用',<U.Blockquote>每一个存在的元素，都应该有充分的理由。</U.Blockquote>],
      ['InlineQuote','行内引用',<div>他说：<U.InlineQuote lang="zh">先看原型。</U.InlineQuote></div>],
      ['Emphasis','强调',<div>这件事要在 <U.Emphasis>今天</U.Emphasis> 完成。</div>],
      ['Strong','重要文本',<div>请先 <U.Strong>保存修改</U.Strong>。</div>],
      ['Strikethrough','删除线',<div><U.Strikethrough>草稿</U.Strikethrough> 已发布</div>],
      ['Superscript','上标',<div>面积为 32 m<U.Superscript>2</U.Superscript></div>],
      ['Subscript','下标',<div>H<U.Subscript>2</U.Subscript>O</div>],
      ['Abbreviation','缩写',<div><U.Abbreviation title="User Interface">UI</U.Abbreviation> 设计</div>],
      ['BidiIsolate','双向文本隔离',<div>来自 <U.BidiIsolate>مرحبا</U.BidiIsolate> 的问候。</div>],
      ['Cite','作品引用',<div>摘自 <U.Cite>《设计笔记》</U.Cite></div>],
      ['Variable','变量',<div><U.Variable>x</U.Variable> + <U.Variable>y</U.Variable> = 10</div>],
      ['SampleOutput','示例输出',<U.SampleOutput>Ready in 120 ms</U.SampleOutput>],
      ['Definition','术语定义',<div><U.Definition>原子</U.Definition> 是基本的界面单元。</div>],
      ['Small','小号附注',<U.Small>上次编辑于昨天 14:20</U.Small>],
    ]],
    ['inputs','组合输入',[
      ['SearchField','搜索框',<U.SearchField label="搜索" defaultValue="设计稿" placeholder="搜索文件" clearLabel="清空"/>],
      ['PasswordField','密码框',<U.PasswordField label="密码" defaultValue="Preview123" toggleLabel="显示或隐藏密码"/>],
      ['NumberField','数字输入',<U.NumberField label="重试次数" defaultValue={3} min={0} decrementLabel="减少" incrementLabel="增加"/>],
      ['Combobox','可搜索下拉选择',<U.Combobox label="语言" placeholder="查找语言" options={options} emptyText="无匹配结果"/>],
      ['OtpField','验证码',<U.OtpField label="验证码" defaultValue="358"/>],
    ]],
    ['choice','组合选择',[
      ['RadioGroup','单选组',<U.RadioGroup label="语言偏好" options={options} defaultValue="English"/>],
      ['ToggleGroup','切换按钮组',<Row><U.ToggleGroup label="筛选" multiple items={choices} defaultValue={['收藏']}/></Row>],
      ['SegmentedControl','分段选择',<U.SegmentedControl aria-label="会话类型" options={choices} defaultValue="全部"/>],
    ]],
    ['navigation','导航与内容',[
      ['Tabs','标签页',<U.Tabs label="设置" items={items} defaultValue="a"/>],
      ['Accordion','折叠组',<U.Accordion items={items} defaultValue={['a']}/>],
    ]],
    ['float','浮层与反馈',[
      ['Dialog','对话框',<Row><U.Button onClick={()=>setOpen(true)}>打开对话框</U.Button><U.Dialog open={open} onOpenChange={setOpen} title="删除这条笔记？" description="这是组件预览，不会删除实际内容。" closeLabel="取消" danger confirm={{label:'删除',onConfirm:()=>{setOpen(false);done('已确认')}}}/></Row>],
      ['Drawer','抽屉',<Row><U.Drawer title="阅读偏好" closeLabel="关闭" trigger={<U.Button icon="panelRight">打开抽屉</U.Button>}><U.Switch label="自动换行" defaultChecked/></U.Drawer></Row>],
      ['Menu','菜单',<Row><U.Menu trigger={<U.Button icon="moreHorizontal">更多操作</U.Button>} items={['收藏','置顶','删除'].map((label,i)=>({id:label,label,icon:['star','pin','trash'][i],destructive:i===2,onSelect:()=>i===2?setOpen(true):done('已'+label)}))}/></Row>],
      ['Popover','弹出面板',<Row><U.Popover title="筛选" trigger={<U.Button icon="filter">筛选</U.Button>}><U.Checkbox label="仅显示收藏"/></U.Popover></Row>],
      ['Tooltip','悬浮提示',<Row><U.Tooltip content="收藏笔记"><U.Button icon="star" aria-label="收藏笔记"/></U.Tooltip><U.Text variant="secondary">悬停或聚焦查看</U.Text></Row>],
      ['Toast','临时消息',<Row><U.Button onClick={()=>done('偏好已保存')}>成功提示</U.Button><U.Button onClick={()=>notify({type:'error',title:'保存失败',description:'请稍后重试。'})}>错误提示</U.Button></Row>],
    ]],
    ['forms','表单组合',[
      ['SettingRow','设置行',<U.Stack gap="lg"><U.SettingRow label="显示名称" htmlFor="display-name"><U.Input id="display-name" aria-label="显示名称" defaultValue="林舟"/></U.SettingRow><U.SettingRow label="桌面通知" description="回复完成时通知我" compact><U.Switch aria-label="桌面通知" defaultChecked/></U.SettingRow></U.Stack>,true],
      ['FormSection','表单分组',<U.FormSection title="阅读偏好" description="仅在当前设备生效"><U.Select label="语言" options={options} defaultValue="简体中文"/><U.Switch label="展开工具详情"/></U.FormSection>],
      ['KeyValueRow','键值输入行',hasKey?<U.KeyValueRow keyField={{'aria-label':'键',defaultValue:'Accept',placeholder:'键'}} valueField={{'aria-label':'值',defaultValue:'text/plain',placeholder:'值'}} removeLabel="移除请求头" onRemove={()=>setHasKey(false)}/>:<Row><U.Button icon="plus" onClick={()=>setHasKey(true)}>添加请求头</U.Button></Row>],
      ['RepeatableFields','可增删字段组',<FieldsDemo/>,true],
      ['FormActions','表单操作栏',<form onSubmit={event=>{event.preventDefault();done()}}><U.FormActions submit={{label:'保存'}} cancel={{label:'取消',onClick:()=>done('已取消')}} destructive={{label:'删除',onClick:()=>setOpen(true)}}/></form>,true],
      ['InlineEditor','行内编辑器',<EditorDemo/>,true],
    ]],
    ['directory','导航与目录',[
      ['NavigationBar','导航栏',<U.NavigationBar title="系统设置" back={{label:'返回',onClick:()=>done('已返回')}} close={{label:'关闭',onClick:()=>done('已关闭')}}/>],
      ['NavigationRow','导航行',<U.Stack gap="xs">{['外观','工作区'].map((label,i)=><U.NavigationRow key={label} label={label} icon={i?'folder':'palette'} current={nav===label} onClick={()=>setNav(label)}/>)}</U.Stack>],
      ['DirectoryGroup','目录分组',<U.DirectoryGroup title="收藏夹" count={2}>{['工作区笔记','阅读清单'].map(title=><U.DirectoryRow key={title} title={title} leading={<U.Icon name="folder"/>} current={folder===title} onClick={()=>setFolder(title)}/>)}</U.DirectoryGroup>],
      ['DirectoryRow','目录行',<U.DirectoryRow title="OpenAI" detail="已启用 3 个模型" leading={<U.ProviderIcon provider="openai" size="lg"/>} onClick={()=>done('已选择 OpenAI')}/>],
    ]],
    ['search','搜索与筛选',[
      ['FilterBar','筛选栏',<FilterDemo/>,true],
      ['SearchableMenu','可搜索菜单',<Row><U.SearchableMenu trigger={<U.Button icon="chevronDown">{menuValue}</U.Button>} groups={menuGroups} searchLabel="搜索笔记和设置" emptyText="无匹配结果" value={menuValue} onSelect={setMenuValue}/></Row>],
      ['KeywordHighlight','关键词高亮',<><U.SearchField aria-label="关键词" clearLabel="清空" value={keywords} onValueChange={setKeywords}/><U.Text><U.KeywordHighlight text="从设计笔记中提取界面设计要点。" query={keywords}/></U.Text></>],
      ['SearchResultItem','搜索结果项',<U.Stack gap="xs">{notes.slice(0,2).map(note=><U.SearchResultItem key={note.title} {...note} meta={note.group} icon="fileText" query="设计" onClick={()=>done(`已选择${note.title}`)}/>)}</U.Stack>,true],
    ]],
    ['selection','批量操作',[
      ['SelectionRow','多选行',<U.SelectionRow label="设计讨论" detail="整理会议结论和后续任务" meta="昨天" checked={checked} onCheckedChange={setChecked}/>,true],
      ['BatchActionBar','批量操作栏',<SelectionDemo/>,true],
    ]],
    ['content','内容操作',[
      ['CopyButton','复制按钮',<U.Row><U.Code>Sense</U.Code><U.CopyButton {...copyLabels} text="Sense"/><U.CopyButton {...copyLabels} text="Sense" showLabel/></U.Row>],
      ['CopyableText','可复制文本',<U.CopyableText {...copyLabels} label="工作区路径" text="workspace/sense/notes"/>],
      ['AttachmentBar','附件条',<AttachmentDemo/>,true],
      ['QuoteBar','引用条',quoted?<U.QuoteBar label="引用" text="简洁不是简单地减少元素。" clearLabel="取消引用" onClear={()=>setQuoted(false)}/>:<Row><U.Button icon="quote" onClick={()=>setQuoted(true)}>重新引用</U.Button></Row>],
      ['ImagePreview','图片预览',<Row><U.Button icon="image" onClick={()=>setPreview(true)}>预览图片</U.Button><U.ImagePreview open={preview} onOpenChange={setPreview} src="/sense.svg" alt="Sense 标志" title="Sense.svg" closeLabel="关闭预览"/></Row>],
    ]],
    ['states','加载与恢复',[
      ['EmptyState','空状态',<U.EmptyState title="暂无收藏" description="收藏的笔记会显示在这里。" icon="bookmark"/>],
      ['RetryState','失败重试',<RetryDemo/>],
      ['SkeletonGroup','加载骨架组合',<U.SkeletonGroup label="正在加载" rows={['directory','field','control','text']}/>,true],
    ]],
    ['organisms','设置与模型',organisms],
  ]
  const firstMolecule=groups.findIndex(([id])=>id==='inputs')
  const firstOrganism=groups.findIndex(([id])=>id==='organisms')
  const count=sections=>sections.reduce((total,[,,entries])=>total+entries.length,0)
  const sections={0:['原子组件',groups.slice(0,firstMolecule)],[firstMolecule]:['分子组件',groups.slice(firstMolecule,firstOrganism)],[firstOrganism]:['组织组件',groups.slice(firstOrganism)]}
  React.useEffect(()=>{if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView()},[])
  return <U.Surface variant="canvas"><header className="preview-header"><div className="bar"><div className="brand"><img src="/sense.svg" width="26" alt=""/>Sense<small>组件预览</small></div><div className="tools"><Pair values={{desktop:'桌面',mobile:'移动'}} value={platform} change={setPlatform}/><Pair values={{light:'浅色',dark:'深色'}} value={theme} change={setTheme}/></div></div></header>
  <div className="catalog"><nav className="sidebar">{groups.map(([id,title],i)=><React.Fragment key={id}>{sections[i]&&<div className="sidebar-label">{sections[i][0]}<span>{count(sections[i][1])}</span></div>}<a className="navitem" href={'#'+id} aria-current={id===active?'location':undefined} onClick={()=>setActive(id)}><small>{String(i+1).padStart(2,'0')}</small>{title}</a></React.Fragment>)}</nav>
  <main className="sections">{groups.map(([id,title,entries])=><section key={id} className="shelf" id={id}><div className="section-title"><U.Heading level={2} variant="heading">{title}</U.Heading><small>{entries.length}</small></div><div className="samples">{entries.map(([name,label,demo,wide])=><article key={name} className={'sample'+(wide?' wide':'')}><div className="item-name"><U.Text variant="label">{label}</U.Text><code>{name}</code></div><div className="demo">{demo}</div></article>)}</div></section>)}</main></div></U.Surface>
}
function Preview(){
  const [theme,setTheme]=useState('light')
  const [platform,setPlatform]=useState(innerWidth<720?'mobile':'desktop')
  return <U.ThemeProvider theme={theme} platform={platform}><U.Toast label="通知" closeLabel="关闭"><Library {...{theme,platform,setTheme,setPlatform}}/></U.Toast></U.ThemeProvider>
}
createRoot(document.getElementById('root')).render(<Preview/>)
