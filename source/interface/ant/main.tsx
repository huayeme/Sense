import { useLayoutEffect, useRef } from 'react';
import { Avatar, Button, Layout, Segmented, Skeleton, Switch } from 'antd';
import { Bubble, Conversations } from '@ant-design/x';
import { FormOutlined, LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, SearchOutlined, SettingOutlined } from '@ant-design/icons';
import { i18n } from '../i18n/index.ts';
import type { Preferences, SessionUsage } from '../index.ts';
import { mount } from './mount.tsx';
import { Usage } from './usage.tsx';

// Existing controllers own the DOM for inline renaming, history, and streamed replies.
export function Slot({ node }: { node: HTMLElement }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { ref.current!.replaceChildren(node); }, [node]);
  return <span className="sense-slot" ref={ref} />;
}

type Group = { label: string; rows: HTMLElement[] };
type Sidebar = {
  name: string; profile: Preferences['profile']; groups: Group[];
  loading: boolean; failure?: HTMLElement;
};
type Controls = { create(): void; settings(): void; logout(): void; search(): void; mobile: boolean };

export function mountFrame(app: HTMLElement, controls: Controls) {
  const view = mount(app);
  const usageHost = document.createElement('span');
  const usageView = mount(usageHost);
  function setUsage(id?: string, usage?: SessionUsage) {
    usageHost.hidden = !usage;
    usageView.render(usage ? <Usage key={id} usage={usage} /> : null);
  }
  const keys = new WeakMap<HTMLElement, string>();
  let sequence = 0;
  const search = controls.mobile ? i18n.search.global : i18n.chat.shortcut;
  function render({ name, profile, groups, loading, failure }: Sidebar) {
    view.render(<Layout className="sense-app-frame">
      <aside className="sense-side">
        <header className="ui-topbar ui-topbar-sidebar">
          <div className="ui-topbar-start"><span className="sense-side-name t-heading" title={name}>{name}</span></div>
          <Button className="sense-collapse" type="text" aria-label={i18n.chat.collapseSidebar}
            title={i18n.chat.collapseSidebar} icon={<MenuFoldOutlined />} />
        </header>
        {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : failure ? <Slot node={failure} /> : <>
          <div className="sense-side-new"><Button block icon={<FormOutlined />} onClick={controls.create}>{i18n.chat.create}</Button></div>
          <div className="sense-side-list">
            {groups.map(({label, rows}) => <section key={label}>
              <div className="sense-side-group t-group">{label}</div>
              {!!rows.length && <Conversations items={rows.map(row => {
                if (!keys.has(row)) keys.set(row, String(++sequence));
                return { key: keys.get(row)!, label: <Slot node={row} /> };
              })} />}
            </section>)}
          </div>
        </>}
        {!failure && <footer className="sense-side-foot">
          <Avatar size={34} src={profile.avatar || undefined}>{Array.from(profile.displayName)[0]?.toUpperCase()}</Avatar>
          <span className="sense-side-user" title={profile.displayName}>{profile.displayName}</span>
          <Button type="text" icon={<SettingOutlined />} onClick={controls.settings} title={i18n.chat.systemSettings} aria-label={i18n.chat.systemSettings} />
          {!loading && <Button type="text" icon={<LogoutOutlined />} onClick={controls.logout} title={i18n.security.logout} aria-label={i18n.security.logout} />}
        </footer>}
      </aside>
      <div className="sense-chat-pane">
        <header className="ui-topbar ui-topbar-chat">
          <div className="ui-topbar-start">
            <Button className="sense-expand" type="text" icon={<MenuUnfoldOutlined />} title={i18n.chat.expandSidebar} aria-label={i18n.chat.expandSidebar} />
            <span className="t-heading" />
          </div>
          <div className="ui-topbar-end"><Slot node={usageHost} /><Button type="text" icon={<SearchOutlined />} title={search} aria-label={search}
            aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={controls.search} /></div>
        </header>
        <div className="sense-chat-body" />
        <div className="sense-chat-foot" />
      </div>
    </Layout>);
  }
  return { render, setUsage };
}

export function segmented<V extends string>(config: {
  options: { value: V; label: string; disabled?: boolean }[]; value: V; label?: string; onChange?(value: V): void;
}) {
  const root = document.createElement('div');
  const view = mount(root);
  function setValue(value: V) {
    view.render(<Segmented<V> value={value} options={config.options} aria-label={config.label}
      onChange={next => { setValue(next); config.onChange?.(next); }} />);
  }
  setValue(config.value);
  return { root, setValue };
}

export function switchRow(label: string, options: {
  checked?: boolean; disabled?: boolean; label?: string; description?: string; onChange?(value: boolean): void;
}) {
  const root = document.createElement('div');
  root.className = 'ui-row ui-row-switch';
  const view = mount(root);
  function setChecked(checked: boolean) {
    view.render(<>
      <div className="ui-row-text"><span className="ui-row-label">{label}</span>
        {options.description && <span className="ui-row-desc t-caption">{options.description}</span>}
      </div>
      <div className="ui-row-control"><Switch checked={checked} aria-label={options.label || label} disabled={options.disabled}
        onChange={next => { setChecked(next); options.onChange?.(next); }} /></div>
    </>);
  }
  setChecked(!!options.checked);
  return { root, setChecked };
}

// Keep streamed Markdown, tool output and edit actions owned by the existing timeline.
export function messageBubble(content: string | HTMLElement, actions: HTMLElement) {
  const host = document.createElement('div');
  const question = typeof content === 'string';
  host.className = question ? 'sense-question' : 'sense-msg-ai';
  mount(host).render(<Bubble placement={question ? 'end' : 'start'} variant={question ? 'filled' : 'borderless'}
    content={question ? content : <Slot node={content} />} footer={<Slot node={actions} />} />);
  return host;
}
