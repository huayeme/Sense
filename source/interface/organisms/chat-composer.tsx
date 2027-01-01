import { useRef, type ReactNode, type Ref } from 'react';
import { Button } from '../atoms/button.tsx';
import { Row, Stack } from '../atoms/layout.tsx';
import type { SelectOption } from '../atoms/select.tsx';
import { Status } from '../atoms/status.tsx';
import { Surface } from '../atoms/surface.tsx';
import { Textarea } from '../atoms/textarea.tsx';
import { i18n } from '../i18n/index.ts';
import { isPhysicalEnter } from '../keyboard.ts';
import { AttachmentBar, type AttachmentItem } from '../molecules/attachment-bar.tsx';
import { FilePicker } from '../molecules/file-picker.tsx';
import { Menu } from '../molecules/menu.tsx';
import { QuoteBar } from '../molecules/quote-bar.tsx';
import { SearchableMenu, type SearchableMenuGroup } from '../molecules/searchable-menu.tsx';

const { chat, ui } = i18n;

export interface ChatComposerProps {
  value: string;
  onValueChange: (text: string) => void;
  onSend: (text: string) => void;
  onStop?: () => void;
  onUnavailable?: () => void;
  running?: boolean;
  compacting?: boolean;
  disabled?: boolean;
  placeholder?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  quote?: { text: string; onClear: () => void };
  attachments?: {
    items: readonly AttachmentItem[];
    onRemove: (id: string) => void;
    onFiles: (files: File[]) => void;
  };
  model: {
    groups: readonly SearchableMenuGroup[];
    value: string | null;
    onSelect: (value: string) => void;
    onConfigure: () => void;
    loading?: boolean;
    failed?: boolean;
  };
  thinking?: { options: readonly SelectOption[]; value: string; onSelect: (value: string) => void };
  suggestions?: ReactNode;
}

export function ChatComposer({
  value, onValueChange, onSend, onStop, onUnavailable, running, compacting, disabled, placeholder, inputRef,
  quote, attachments, model, thinking, suggestions,
}: ChatComposerProps) {
  const add = useRef<HTMLButtonElement>(null);
  const busy = !!(running || compacting);
  const models = model.groups.flatMap(group => group.items);
  const selected = models.find(option => option.value === model.value && !option.disabled);
  const level = thinking?.options.find(option => option.value === thinking.value);
  const hasContent = !!value.trim() || !!attachments?.items.length;
  const canSend = !disabled && !busy && !model.loading && !model.failed && !!selected && hasContent;
  const stopLabel = compacting ? chat.stopCompacting : chat.stop;
  const label = selected?.label || chat.selectModel;
  function send() {
    if (canSend) onSend(value.trim());
  }

  return (
    <Surface variant="composer" role="group" aria-label={chat.message} inert={disabled}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = attachments?.onFiles && !disabled ? 'copy' : 'none';
      }}
      onDrop={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (disabled || !attachments?.onFiles) return;
        const files = Array.from(event.dataTransfer.items)
          .filter(item => item.kind === 'file' && !item.webkitGetAsEntry?.()?.isDirectory)
          .map(item => item.getAsFile()).filter(file => file !== null);
        if (files.length) attachments.onFiles(files);
      }}>
      {quote && <QuoteBar label={chat.quote} text={quote.text} clearLabel={chat.clearQuote} onClear={quote.onClear} />}
      {attachments && <AttachmentBar label={ui.attachment} items={attachments.items} addButtonRef={add}
        removeLabel={ui.remove} onRemove={attachments.onRemove} />}
      {compacting && <Status>{chat.compacting}</Status>}
      {!busy && suggestions}
      <Textarea variant="message" ref={inputRef} aria-label={chat.message} placeholder={placeholder ?? chat.placeholder}
        value={value} onValueChange={onValueChange} disabled={disabled}
        onPaste={event => {
          if (!attachments?.onFiles || disabled) return;
          const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
          if (!images.length) return;
          event.preventDefault();
          attachments.onFiles(images);
        }}
        onKeyDown={event => {
          if (event.defaultPrevented || !isPhysicalEnter(event.nativeEvent)) return;
          event.preventDefault();
          if (event.repeat || busy) return;
          if (hasContent && !selected) onUnavailable?.();
          else send();
        }} />
      <Row gap="xs">
        {attachments && <FilePicker label={ui.addAttachment} multiple onFiles={attachments.onFiles}>
          {open => <Menu side="top" trigger={<Button ref={add} variant="ghost" icon="plus" aria-label={ui.addAttachment} />}
            items={[
              { id: 'image', icon: 'image', label: i18n.settings.image, onSelect: () => open('image/*') },
              { id: 'file', icon: 'file', label: ui.file, onSelect: () => open() },
            ]} />}
        </FilePicker>}
        <Stack grow align="start">
          {model.failed || !models.length ? (
            <Button variant="ghost" icon={model.failed ? 'refresh' : 'cpu'} loading={model.loading}
              disabled={busy} onClick={model.onConfigure}>{model.failed ? i18n.recovery.models : chat.configureModel}</Button>
          ) : (
            <SearchableMenu side="top" groups={model.groups} value={selected?.value ?? null} onSelect={model.onSelect}
              searchLabel={chat.searchModels} emptyText={i18n.providers.noMatches}
              trigger={<Button variant="ghost" picker disabled={busy} loading={model.loading} title={label}
                aria-label={selected ? ui.withMeta(chat.selectModel, label) : label}>{label}</Button>} />
          )}
        </Stack>
        {thinking && thinking.options.length > 1 && (
          <Menu side="top" trigger={<Button variant="ghost" picker disabled={busy || model.loading}
            aria-label={level ? ui.withMeta(chat.thinking, level.label) : chat.thinking}>
            {level?.value === 'auto' ? i18n.settings.shortDefault : level?.label ?? chat.thinking}
          </Button>} items={thinking.options.map(option => ({
            id: option.value, label: option.label, disabled: option.disabled,
            icon: option.value === thinking.value ? 'check' : undefined, onSelect: () => thinking.onSelect(option.value),
          }))} />
        )}
        {busy ? <Button variant="dangerGhost" icon="stop" aria-label={stopLabel} disabled={!onStop} onClick={onStop} />
          : <Button variant="ghost" icon="send" aria-label={chat.send} disabled={!canSend} onClick={send} />}
      </Row>
    </Surface>
  );
}
