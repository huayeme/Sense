import { useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { Button } from '../atoms/button.tsx';
import { ComposerControls, ComposerDivider, ComposerFrame, ComposerToolbar } from '../atoms/chat.tsx';
import type { SelectOption } from '../atoms/select.tsx';
import { Status } from '../atoms/status.tsx';
import { Textarea } from '../atoms/textarea.tsx';
import { i18n } from '../i18n/index.ts';
import { bindSendOnEnter } from '../keyboard.ts';
import { AttachmentBar, type AttachmentItem } from '../molecules/attachment-bar.tsx';
import { FilePicker } from '../molecules/file-picker.tsx';
import { Menu } from '../molecules/menu.tsx';
import { Suggestions } from '../molecules/popover.tsx';
import { QuoteBar } from '../molecules/quote-bar.tsx';
import { SearchableMenu, type SearchableMenuGroup } from '../molecules/searchable-menu.tsx';
import { useFileDrop } from '../molecules/use-file-drop.ts';

const { chat, ui } = i18n;

export interface ChatComposerProps {
  value: string;
  onValueChange: (text: string) => void;
  onSend: (text: string) => void;
  sendOnEnter: boolean;
  onStop?: () => void;
  running?: boolean;
  compacting?: boolean;
  disabled?: boolean;
  placeholder?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  quote?: { text: string; onClear: () => void };
  attachments?: {
    items: readonly AttachmentItem[];
    dropTarget?: HTMLElement;
    onRemove: (id: string) => void;
    onFiles: (files: File[]) => void;
  };
  model: {
    groups: readonly SearchableMenuGroup[];
    value: string | null;
    onSelect: (value: string) => void;
    onConfigure: () => void;
    actionLabel?: string;
    loading?: boolean;
    failed?: boolean;
  };
  thinking?: { options: readonly SelectOption[]; value: string; onSelect: (value: string) => void };
  suggestions?: ReactNode;
  centered?: boolean;
}

export function ChatComposer({
  value, onValueChange, onSend, sendOnEnter, onStop, running, compacting, disabled, placeholder, inputRef,
  quote, attachments, model, thinking, suggestions, centered,
}: ChatComposerProps) {
  const add = useRef<HTMLButtonElement>(null);
  const onFiles = disabled ? undefined : attachments?.onFiles;
  const frame = useFileDrop(onFiles, attachments?.dropTarget);
  const busy = !!(running || compacting);
  const models = model.groups.flatMap(group => group.items);
  const selected = models.find(option => option.value === model.value && !option.disabled);
  const level = thinking?.options.find(option => option.value === thinking.value);
  const hasContent = !!value.trim() || !!attachments?.items.length;
  const canSend = !disabled && !busy && !model.loading && !model.failed && !!selected && hasContent;
  const stopLabel = compacting ? chat.stopCompacting : chat.stop;
  const label = selected?.label || model.actionLabel || chat.selectModel;
  function send() {
    if (canSend) onSend(value);
  }
  const input = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(inputRef, () => input.current!, []);
  const submit = useEffectEvent(send);
  useLayoutEffect(() => {
    if (sendOnEnter) return bindSendOnEnter(input.current!, submit);
  }, [sendOnEnter]);

  return (
    <ComposerFrame ref={frame} role="group" aria-label={chat.message} inert={disabled}>
      {quote && <QuoteBar label={chat.quote} text={quote.text} clearLabel={chat.clearQuote} onClear={quote.onClear} />}
      {attachments && <AttachmentBar label={ui.attachment} items={attachments.items} addButtonRef={add}
        removeLabel={ui.remove} onRemove={attachments.onRemove} />}
      {compacting && <Status>{chat.compacting}</Status>}
      {!busy && !disabled && suggestions && (centered ? <Suggestions anchor={frame}>{suggestions}</Suggestions> : suggestions)}
      <Textarea variant="message" ref={input} enterKeyHint={sendOnEnter ? 'send' : 'enter'}
        aria-label={chat.message} placeholder={placeholder ?? chat.placeholder}
        value={value} onValueChange={onValueChange} disabled={disabled}
        onPaste={event => {
          if (!onFiles) return;
          const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
          if (!images.length) return;
          event.preventDefault();
          onFiles(images);
        }} />
      <ComposerToolbar>
        {attachments && <FilePicker label={ui.addAttachment} multiple onFiles={attachments.onFiles}>
          {open => <Menu side="top" trigger={<Button ref={add} variant="ghost" size="sm" icon="plus" aria-label={ui.addAttachment} />}
            items={[
              { id: 'image', icon: 'image', label: i18n.settings.image, onSelect: () => open('image/*') },
              { id: 'file', icon: 'file', label: ui.file, onSelect: () => open() },
            ]} />}
        </FilePicker>}
        <ComposerControls>
          {model.failed || !models.length ? (
            <Button variant="ghost" size="sm" icon={model.failed ? 'refresh' : 'cpu'} loading={model.loading}
              disabled={busy} onClick={model.onConfigure}>{model.failed ? i18n.recovery.models : model.actionLabel ?? chat.configureModel}</Button>
          ) : (
            <SearchableMenu side="top" groups={model.groups} value={selected?.value ?? null} onSelect={model.onSelect}
              searchLabel={chat.searchModels} emptyText={i18n.providers.noMatches}
              trigger={<Button variant="ghost" size="sm" picker disabled={busy} loading={model.loading}
                aria-label={selected ? ui.withMeta(chat.selectModel, label) : label}>{label}</Button>} />
          )}
          {thinking && thinking.options.length > 1 && (
            <>
              <ComposerDivider />
              <Menu side="top" kind="picker" trigger={<Button variant="ghost" size="sm" picker disabled={busy || model.loading}
                aria-label={level ? ui.withMeta(chat.thinking, level.label) : chat.thinking}>
                {level?.label ?? chat.thinking}
              </Button>} items={thinking.options.map(option => ({
                id: option.value, label: option.label, disabled: option.disabled,
                selected: option.value === thinking.value, onSelect: () => thinking.onSelect(option.value),
              }))} />
            </>
          )}
        </ComposerControls>
        {busy ? <Button variant="dangerGhost" size="sm" icon="stop" aria-label={stopLabel} disabled={!onStop} onClick={onStop} />
          : <Button variant="plain" size="sm" icon="send" aria-label={chat.send} disabled={!canSend} onClick={send} />}
      </ComposerToolbar>
    </ComposerFrame>
  );
}
