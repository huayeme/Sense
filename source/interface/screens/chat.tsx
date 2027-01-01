import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { createTemplates, TemplateActions } from '../components/templates.ts';
import type { DraftFile } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { ChatComposer, ChatSidebar, Stack, type ChatSidebarProps, type AttachmentItem } from '../ui.ts';
import { themed, watchTheme } from './screen.tsx';

export function mountChatSidebar(host: HTMLElement) {
  host.dataset.library = '';
  const root = createRoot(host);
  const collapse = createRef<HTMLButtonElement>();
  let props: ChatSidebarProps;
  function render() { root.render(themed(<ChatSidebar {...props} collapseRef={collapse} />, true)); }
  const stop = watchTheme(() => {
    if (host.isConnected) render();
    else { stop(); root.unmount(); }
  });
  return {
    collapseTarget: () => collapse.current,
    update(next: ChatSidebarProps) { props = next; flushSync(render); },
  };
}

// Drafts belong to conversations; only the mounted editor owns object URLs.
export function createDraftFiles() {
  let sequence = 0;
  const entries = new Map<string, DraftFile>();
  return {
    entries,
    get files() { return [...entries.values()]; },
    addFiles(files: DraftFile[]) { for (const file of files) entries.set(String(++sequence), file); },
    clear() { entries.clear(); },
  };
}

type Choice = { value: string; label: string };
interface ComposerOptions extends TemplateActions {
  dropTarget: HTMLElement;
  empty: boolean;
  attachments: ReturnType<typeof createDraftFiles>;
  createTemplates: typeof createTemplates;
  sizeLabel(bytes: number): string;
  quote(): string;
  clearQuote(): void;
  onDraft(text: string): void;
  onSend(text: string, files: DraftFile[]): void;
  onStop(): void;
  onConfigureModel(): void | Promise<void>;
  onUnavailable(message: string): void;
}

export function createComposer<M extends Choice, T extends Choice>(options: ComposerOptions) {
  const { attachments, dropTarget, empty, sizeLabel } = options;
  const root = document.createElement('div');
  root.className = 'sense-chat-composer';
  const view = createRoot(root);
  const input = createRef<HTMLTextAreaElement>();
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.multiple = true;
  const previews = new Map<string, string>();
  let model: {
    groups?: { label: string; items: M[] }[]; choice?: M; retry?: boolean; hint?: string; onChange(choice: M): void;
  };
  let thinking: { current: T; items: T[]; onChange(choice: T): void };
  let state: {
    draft: string; placeholder: string; archived: boolean; loading: boolean; waiting: boolean;
    blocked: boolean; running: boolean; compacting: boolean;
  };
  let disposed = false;
  const focus = () => input.current?.focus({ preventScroll: true });
  const templates = options.createTemplates(options, !empty, text => { change(text); focus(); });
  function mountTemplates(host: HTMLDivElement | null) {
    if (host) host.append(templates.root);
  }

  function change(text: string) {
    if (disposed) return;
    state.draft = text;
    options.onDraft(text);
    templates.update(text, state.running, state.compacting);
    flushSync(render);
  }
  function add(files: File[]) {
    if (disposed || state.blocked || state.archived || !files.length) return;
    attachments.addFiles(files);
    flushSync(render);
    focus();
  }
  picker.onchange = () => {
    add(Array.from(picker.files ?? []));
    picker.value = '';
  };
  function items(): AttachmentItem[] {
    for (const [id, url] of previews) {
      if (attachments.entries.has(id)) continue;
      URL.revokeObjectURL(url);
      previews.delete(id);
    }
    return Array.from(attachments.entries, ([id, file]) => {
      let previewUrl: string | undefined;
      if (file.type.startsWith('image/')) {
        if (file instanceof File) {
          previewUrl = previews.get(id) ?? URL.createObjectURL(file);
          previews.set(id, previewUrl);
        } else previewUrl = file.previewUrl;
      }
      return { id, name: file.name, sizeLabel: sizeLabel(file.size), previewUrl,
        previewLabel: i18n.ui.zoom(file.name), closeLabel: i18n.ui.closeImage };
    });
  }
  function render() {
    if (disposed) return;
    const groups = (model.groups ?? []).map((group, index) => ({ ...group, id: String(index) }));
    const quote = options.quote();
    view.render(themed(
      <Stack measure="reading" gap="none">
        <div ref={mountTemplates} />
        <ChatComposer inputRef={input} value={state.draft} onValueChange={change}
          placeholder={state.placeholder} disabled={state.archived || state.blocked} running={state.running} compacting={state.compacting}
          quote={quote ? { text: quote, onClear: options.clearQuote } : undefined}
          attachments={{ items: items(), onFiles: add,
            onAdd(kind) { picker.accept = kind === 'image' ? 'image/*' : ''; picker.click(); },
            onRemove(id) { attachments.entries.delete(id); flushSync(render); },
          }}
          model={{ groups, value: model.choice?.value ?? null, loading: state.loading || state.waiting, failed: model.retry,
            onConfigure: options.onConfigureModel,
            onSelect(value) {
              const next = groups.flatMap(group => group.items).find(item => item.value === value);
              if (next) model.onChange(next);
            },
          }}
          thinking={{ value: thinking.current.value, options: thinking.items, onSelect(value) {
            const next = thinking.items.find(item => item.value === value);
            if (next) thinking.onChange(next);
          } }}
          onUnavailable={() => { if (model.hint) options.onUnavailable(model.hint); }}
          onSend={text => options.onSend(text, attachments.files)} onStop={state.running ? options.onStop : undefined} />
      </Stack>,
    ));
  }
  const stop = watchTheme(render);
  // Drops outside the editor still belong to the current conversation.
  function drag(event: DragEvent) {
    if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = state.blocked || state.archived ? 'none' : 'copy';
    if (event.type === 'drop') add(Array.from(event.dataTransfer.items)
      .filter(entry => entry.kind === 'file' && !entry.webkitGetAsEntry?.()?.isDirectory)
      .map(entry => entry.getAsFile()).filter(file => file !== null));
  }
  dropTarget.addEventListener('dragover', drag);
  dropTarget.addEventListener('drop', drag);
  return {
    root, focus,
    setModel(next: typeof model) { model = next; },
    setThinking(next: typeof thinking) { thinking = next; },
    update(next: typeof state) {
      state = next;
      templates.update(state.draft, state.running, state.compacting);
      flushSync(render);
    },
    dispose() {
      disposed = true;
      stop();
      dropTarget.removeEventListener('dragover', drag);
      dropTarget.removeEventListener('drop', drag);
      picker.onchange = null;
      view.unmount();
      for (const url of previews.values()) URL.revokeObjectURL(url);
      previews.clear();
    },
  };
}
