import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { DraftFile, Turn } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { AttachmentBar, Button, CopyButton, InlineEditor, QuoteBar, Row, Stack } from '../ui.ts';
import { mountView } from './screen.tsx';

const { chat, ui } = i18n;
export function attachmentSize(bytes: number) {
  let unit = 0;
  while (bytes >= 1024 && unit < ui.units.length - 1) { bytes /= 1024; unit++; }
  return ui.fileSize(Number(bytes.toFixed(1)), ui.units[unit]);
}

function Files({ files }: { files: DraftFile[] }) {
  const [previews, update] = useState(new Map<File, string>());
  useEffect(() => {
    const urls = new Map<File, string>();
    for (const file of files) {
      if (file instanceof File && file.type.startsWith('image/') && !urls.has(file)) urls.set(file, URL.createObjectURL(file));
    }
    if (urls.size) update(urls);
    return () => { for (const url of urls.values()) URL.revokeObjectURL(url); };
  }, [files]);
  return <AttachmentBar label={ui.attachment} items={files.map((file, index) => ({
    id: String(index), name: file.name, sizeLabel: attachmentSize(file.size),
    previewUrl: file instanceof File ? previews.get(file) : file.type.startsWith('image/') ? file.previewUrl : undefined,
    previewLabel: ui.zoom(file.name), closeLabel: ui.closeImage,
  }))} />;
}

type Action = 'question' | 'reply' | 'regenerate';
export interface MessageRow {
  key: string; turn: Turn; user: HTMLElement; tools: HTMLElement;
  edit(button: HTMLButtonElement): void;
  fork(action: Action, button: HTMLButtonElement): Promise<void>;
}
function Fork({ action, row, disabled }: { action: Action; row: MessageRow; disabled: boolean }) {
  const [busy, wait] = useState(false);
  const regenerate = action === 'regenerate';
  return <Button variant="ghost" icon={regenerate ? 'refresh' : 'fork'} disabled={disabled} loading={busy}
    aria-label={regenerate ? chat.regenerate : action === 'question' ? chat.branchQuestion : chat.branchReply}
    onClick={async event => {
      wait(true);
      try { await row.fork(action, event.currentTarget); } finally { wait(false); }
    }} />;
}
function Actions({ row, reply, running, archived, quote }: {
  row: MessageRow; reply?: boolean; running: boolean; archived: boolean; quote(text: string): void;
}) {
  const text = reply ? row.turn.answer : row.turn.question;
  return <Row gap="xs" wrap>
    {text && <CopyButton text={text} copyLabel={reply ? chat.copyReply : chat.copyQuestion}
      copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} />}
    {!archived && <>
      {text && <Button variant="ghost" icon="quote" aria-label={reply ? chat.quoteReply : chat.quoteQuestion} onClick={() => quote(text)} />}
      {!reply && text && <Button variant="ghost" icon="edit" aria-label={chat.editQuestion} disabled={running} onClick={e => row.edit(e.currentTarget)} />}
      {reply && <Fork row={row} action="regenerate" disabled={running} />}
      <Fork row={row} action={reply ? 'reply' : 'question'} disabled={running} />
    </>}
  </Row>;
}

// One React tree for the active timeline; streamed Markdown keeps its own DOM.
export function mountMessages(host: HTMLElement, quote: (text: string) => void) {
  let rows: MessageRow[] = [], running = false, archived = false;
  const view = mountView(host, () => rows.flatMap(row => {
    const { turn, user, tools, key } = row;
    const props = { row, running, archived, quote };
    return [
      !user.hidden && createPortal(<>
        {turn.quote && <QuoteBar label={chat.quote} text={turn.quote} />}
        {!!turn.attachments?.length && <Files files={turn.attachments} />}
        {turn.question && <span className="sense-question">{turn.question}</span>}
        <Actions {...props} />
      </>, user, key + ':question'),
      !turn.pending && !!turn.answer && createPortal(<Actions {...props} reply />, tools, key + ':reply'),
    ];
  }));
  return {
    update(next: MessageRow[], readOnly: boolean, busy: boolean) {
      rows = next; archived = readOnly; running = busy;
      flushSync(view.refresh);
    },
    setRunning(busy: boolean) {
      if (busy === running) return;
      running = busy;
      flushSync(view.refresh);
    },
  };
}

export function mountQuestionEditor(host: HTMLElement, turn: Turn, draft: { text: string }, restore: boolean,
  onSave: (value: string) => Promise<void>, onCancel: () => void) {
  function Editor() {
    const [text, change] = useState(draft.text);
    const [busy, wait] = useState(false);
    return <Stack>
      {!!turn.attachments?.length && <Files files={turn.attachments} />}
      <InlineEditor label={chat.editQuestion} originalValue={turn.question!} value={text} loading={busy} autoFocus={!restore}
        onValueChange={value => { draft.text = value; change(value); }} saveLabel={ui.confirm} cancelLabel={chat.cancel}
        onCancel={onCancel} onSave={async value => {
          wait(true);
          try { await onSave(value.trim()); } finally { wait(false); }
        }} />
    </Stack>;
  }
  return mountView(host, () => <Editor />);
}
