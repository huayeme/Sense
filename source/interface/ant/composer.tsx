import { Button, Select, Skeleton } from 'antd';
import { DownOutlined, SendOutlined, StopOutlined, WarningOutlined } from '@ant-design/icons';
import { Sender } from '@ant-design/x';
import type { DraftFile } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { type createAttachmentBar, providerIcon } from '../components/controls.ts';
import { mount } from './mount.tsx';
import { Slot } from './main.tsx';
import { Templates, type TemplateActions } from './templates.tsx';

type Choice = { value: string; label: string; providerId?: string };
type Group<T> = { label?: string; items: T[] };

interface ComposerOptions extends TemplateActions {
  dropTarget: HTMLElement;
  attachments: ReturnType<typeof createAttachmentBar<DraftFile>>;
  empty: boolean;
  onDraft(text: string): void;
  onSend(text: string, files: DraftFile[]): void;
  onStop(): void;
  onConfigureModel(): void | Promise<void>;
  onUnavailable(message: string): void;
}

// A layout breakpoint says nothing about the keyboard. Preserve native editing
// for IME events, visible software keyboards and unidentified Enter events.
function isSendKey(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return false;
  const { virtualKeyboard } = navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRectReadOnly } };
  return !virtualKeyboard?.boundingRect.height;
}

export function createComposer<M extends Choice, T extends Choice>({
  dropTarget, attachments, empty, templates, createTemplate, onDraft, onSend, onStop, onConfigureModel, onUnavailable,
}: ComposerOptions) {
  const root = document.createElement('div');
  root.className = 'ui-message-field ui-composer';
  root.toggleAttribute('data-empty', empty);
  const view = mount(root);
  let model: Parameters<typeof setModel>[0];
  let thinking: Parameters<typeof setThinking>[0];
  let state: Parameters<typeof update>[0];
  let archived = false, retrying = false;
  const focus = () => root.querySelector('textarea')?.focus({ preventScroll: true });
  attachments.root.oninput = () => { render(); focus(); };
  root.onpaste = event => {
    if (archived || !event.clipboardData) return;
    const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (!images.length) return;
    event.preventDefault();
    attachments.addFiles(images);
  };
  dropTarget.ondragover = event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    const blocked = archived || root.inert;
    event.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
    root.toggleAttribute('data-drop-active', !blocked);
  };
  dropTarget.ondragleave = event => {
    if (!(event.relatedTarget instanceof Node) || !dropTarget.contains(event.relatedTarget)) root.removeAttribute('data-drop-active');
  };
  dropTarget.ondrop = event => {
    root.removeAttribute('data-drop-active');
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (archived || root.inert) return;
    const files = Array.from(event.dataTransfer.items)
      .filter(entry => entry.kind === 'file' && !entry.webkitGetAsEntry?.()?.isDirectory)
      .map(entry => entry.getAsFile()).filter(file => file !== null);
    if (files.length) attachments.addFiles(files);
  };

  function setModel(options: { retry?: boolean; groups?: Group<M>[]; choice?: M; label: string; hint?: string; onChange(choice: M): void }) {
    model = options;
  }

  function setThinking(options: { items: T[]; current: T; unconfigured: boolean; onChange(choice: T): void }) {
    thinking = options;
  }

  function update(next: {
    draft: string; placeholder: string; archived: boolean; loading: boolean; waiting: boolean;
    blocked: boolean; running: boolean; compacting: boolean; canStop: boolean;
  }) {
    state = next;
    archived = next.archived;
    root.inert = next.blocked;
    root.ariaBusy = String(next.waiting);
    render();
  }

  async function configure() {
    if (retrying) return;
    if (!model.retry) return onConfigureModel();
    retrying = true;
    render();
    try { await onConfigureModel(); }
    finally {
      retrying = false;
      if (root.isConnected) render();
    }
  }

  function changeDraft(value: string) {
    state = { ...state, draft: value };
    onDraft(value);
    render();
  }

  function render() {
    const { running, loading, draft, canStop, compacting, waiting } = state;
    const disabled = running ? !canStop : !model.choice || loading || (!draft.trim() && !attachments.files.length);
    const label = compacting ? i18n.chat.stopCompacting : running ? i18n.chat.stop : i18n.chat.send;
    const send = () => {
      if (disabled) return;
      if (running) onStop();
      else onSend(state.draft.trim(), attachments.files);
    };
    const groups = model.groups;
    view.render(waiting ? <Skeleton active paragraph={{ rows: 1 }} /> : <>
      <Slot node={attachments.root} />
      <Sender classNames={{ input: 'ui-message-input' }} value={draft} aria-label={i18n.chat.message} placeholder={state.placeholder} suffix={false}
        autoSize={{ minRows: 1, maxRows: 4 }}
        header={compacting ? <span role="status" className="t-caption">{i18n.chat.compacting}</span> : /^\/\S*$/.test(draft) && <Templates query={draft.slice(1)} existing={!empty} running={running}
          templates={templates} createTemplate={createTemplate} select={command => { changeDraft(command); focus(); }} />}
        onChange={changeDraft}
        onKeyDown={event => {
          if (!isSendKey(event.nativeEvent)) return false;
          event.preventDefault();
          if (!event.repeat && !running) {
            if (model.retry) root.querySelector<HTMLButtonElement>('.sense-configure')?.focus();
            else if (!model.choice && draft.trim() && model.hint) onUnavailable(model.hint);
            else send();
          }
          return false;
        }}
        footer={<div className="ui-composer-bar">
          <div className="ui-composer-left">
            <Slot node={attachments.addButton} />
            <div className="ui-model-pill">
              {groups ? <Select variant="borderless" className="sense-model ui-model-btn" disabled={running}
                aria-label={i18n.chat.selectModel} title={model.hint || i18n.chat.selectModel}
                prefix={model.choice?.providerId && <Slot node={providerIcon(model.choice.providerId)} />}
                placeholder={model.label} value={model.choice?.value} popupMatchSelectWidth={false}
                showSearch={{ optionFilterProp: 'label' }} options={groups.map(group => ({ label: group.label,
                  options: group.items.map(({ value, label }) => ({ value, label })) }))}
                onChange={value => {
                  const item = groups.flatMap(group => group.items).find(item => item.value === value);
                  if (item) model.onChange(item);
                }} /> : <Button type="text" className={`sense-configure ui-model-btn${model.retry ? ' ui-retry' : ''}`} disabled={running || retrying} title={model.hint}
                  icon={retrying ? <span className="ui-spinner" /> : model.retry ? <WarningOutlined /> : undefined} onClick={configure}>{model.label}<DownOutlined /></Button>}
              {thinking.items.length > 1 && <Select variant="borderless" aria-label={i18n.chat.thinking}
                disabled={loading || running} value={thinking.current.value} popupMatchSelectWidth={false}
                labelRender={() => thinking.current.value === 'auto' ? i18n.settings.shortDefault : thinking.current.label}
                options={thinking.items} onChange={value => {
                  const item = thinking.items.find(item => item.value === value);
                  if (item) thinking.onChange(item);
                }} />}
            </div>
          </div>
          <Button className="ui-send-button" type="text" shape="circle" aria-label={label} title={running ? label : model.hint || label}
            disabled={disabled} danger={running} icon={running ? <StopOutlined /> : <SendOutlined />} onClick={send} />
        </div>} />
    </>);
  }
  function dispose() {
    attachments.root.oninput = null;
    view.unmount();
  }
  return { root, focus, setModel, setThinking, update, dispose };
}
