import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider, Drawer, Flex, Grid, Tag } from 'antd';
import { ArrowUpOutlined, MenuFoldOutlined, MenuUnfoldOutlined, MessageOutlined, PlusOutlined } from '@ant-design/icons';
import { Conversations, Sender, Welcome } from '@ant-design/x';
import logo from '../../sense.svg';
import './style.css';

function App() {
  const desktop = Grid.useBreakpoint().md;
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  // Drafts are view state only. Do not create Pi sessions from this preview.
  const [drafts, setDrafts] = useState(['']);
  const [active, setActive] = useState(0);
  function select(index: number) {
    setActive(index);
    setOpen(false);
  }
  function createDraft() {
    const empty = drafts.findIndex(text => !text.trim());
    if (empty !== -1) return select(empty);
    setDrafts([...drafts, '']);
    select(drafts.length);
  }
  const sidebar = <nav>
    <Flex align="center" gap={10} className="brand"><img src={logo} alt="" />Sense</Flex>
    <Button block size="large" icon={<PlusOutlined />} onClick={createDraft}>新对话</Button>
    <p>本页草稿</p>
    <Conversations activeKey={String(active)} onActiveChange={key => select(Number(key))}
      items={drafts.map((text, index) => ({ key: String(index), icon: <MessageOutlined />,
        label: text.trim().split('\n')[0] || '新对话' })).reverse()} />
  </nav>;
  const expanded = desktop ? !collapsed : open;
  return <div className="shell">
    {desktop ? !collapsed && sidebar : <Drawer open={open} placement="left" size={272}
      styles={{ body: { padding: 0 } }} closable={false} onClose={() => setOpen(false)}>{sidebar}</Drawer>}
    <main>
      <Flex component="header" align="center" gap={12}>
        <Button type="text" aria-label={expanded ? '收起会话栏' : '展开会话栏'} aria-expanded={expanded}
          icon={expanded ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
          onClick={() => desktop ? setCollapsed(!collapsed) : setOpen(!open)} />
        <strong>新对话</strong><Tag bordered={false}>界面预览</Tag>
      </Flex>
      <section>
        <Welcome variant="borderless" title={<Flex align="center" gap={14}>
          <img src={logo} width={40} alt="" />今天想做什么？</Flex>}
          styles={{ title: { fontSize: 'clamp(22px, 4vw, 30px)' } }} />
        <Sender value={drafts[active]} autoSize={{ minRows: 3, maxRows: 8 }}
          placeholder="输入消息…" suffix={false}
          onChange={text => setDrafts(drafts.with(active, text))}
          footer={<Flex justify="space-between" align="center">
            <span className="hint">暂未连接后端，刷新后草稿会清空</span>
            <Button type="primary" shape="circle" disabled aria-label="发送" icon={<ArrowUpOutlined />} />
          </Flex>} />
      </section>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={{ token: { colorPrimary: '#c3272b', borderRadius: 10 } }}>
    <App />
  </ConfigProvider>,
);
