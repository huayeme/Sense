import { memo, useLayoutEffect, useReducer, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import type { DraftFile, Turn, Direction, Appearance, Conversation, Part, ReadingMode } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { AttachmentBar, Button, Collapsible, CopyButton, InlineEditor, MessageActions, MessageBubble, MessageGroup, OutgoingMessage, Pre,
  GenerationIndicator, QuoteBar, RetryState, Row, SkeletonGroup, Stack, Status, Text, TurnGroup } from '../ui.ts';
import { Markdown } from './markdown.tsx';
import { mountView } from './screen.tsx';

const { chat, ui } = i18n;
export function attachmentSize(bytes: number) {
  let unit = 0;
  while (bytes >= 1024 && unit < ui.units.length - 1) { bytes /= 1024; unit++; }
  return ui.fileSize(Number(bytes.toFixed(1)), ui.units[unit]);
}

function Files({ files }: { files: DraftFile[] }) {
  const [previews, update] = useState(new Map<File, string>());
  useLayoutEffect(() => {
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
  turn: Turn;
  edit(button: HTMLButtonElement): void;
  fork(action: Action, button: HTMLButtonElement): Promise<void>;
}
function Fork({ action, row, disabled }: { action: Action; row: MessageRow; disabled: boolean }) {
  const [busy, wait] = useState(false);
  const regenerate = action === 'regenerate';
  return <Button variant="ghost" size="xs" icon={regenerate ? 'refresh' : 'fork'} disabled={disabled} loading={busy}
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
  return <MessageActions>
    {text && <CopyButton size="xs" text={text} copyLabel={reply ? chat.copyReply : chat.copyQuestion}
      copiedLabel={i18n.markdown.copied} failedLabel={i18n.errors.copyFailed} />}
    {!archived && <>
      {text && <Button variant="ghost" size="xs" icon="quote" aria-label={reply ? chat.quoteReply : chat.quoteQuestion} onClick={() => quote(text)} />}
      {!reply && text && <Button variant="ghost" size="xs" icon="edit" aria-label={chat.editQuestion} disabled={running} onClick={e => row.edit(e.currentTarget)} />}
      {reply && <Fork row={row} action="regenerate" disabled={running} />}
      <Fork row={row} action={reply ? 'reply' : 'question'} disabled={running} />
    </>}
  </MessageActions>;
}

// Remember explicit choices while a cached turn is off screen. A changed
// reading preference still provides a fresh default for the new mode.
const disclosures = new WeakMap<Turn, Map<string, boolean>>();
type Activity = Exclude<Part, { role: 'assistant' }>;

// Formatting tool arguments is work for the open panel, not its trigger.
function ActivityContent({ part }: { part: Activity }) {
  if (part.role === 'thinking') return <Text as="p" variant="secondary" preserve>{part.text}</Text>;
  return <Stack gap="sm">
    <Stack gap="xs"><Text variant="caption">{chat.toolInput}</Text><Pre>{JSON.stringify(part.args, null, 2)}</Pre></Stack>
    {part.text && <Stack gap="xs"><Text variant="caption">{chat.toolOutput}</Text><Pre>{part.text}</Pre></Stack>}
  </Stack>;
}

// Live parts are mutated in place. Pass their fields separately so a changed
// status or text repaints that card, not every preceding step in the turn.
const ActivityCard = memo(function ActivityCard({ turn, slot, mode, current, ...part }: Activity & {
  turn: Turn; slot: string; mode: ReadingMode; current: boolean;
}) {
  const think = part.role === 'thinking';
  const name = think ? i18n.settings.showThinking : part.name;
  const meta = think ? (current ? chat.generating : undefined) : chat.toolStatus[part.status];
  return <Collapsible variant="activity" defaultOpen={disclosures.get(turn)?.get(slot) ?? (mode === 'expanded')}
    onOpenChange={open => {
      if (!disclosures.has(turn)) disclosures.set(turn, new Map());
      disclosures.get(turn)!.set(slot, open);
    }}
    label={meta ? ui.withMeta(name, meta) : name} badge={think ? chat.thinkingBadge : part.name}
    meta={meta} status={think ? (current ? 'running' : undefined) : part.status}>
    <ActivityContent part={part} />
  </Collapsible>;
});

function Answer({ turn, active, appearance, streams }: {
  turn: Turn; active: boolean; appearance: Appearance; streams: Map<Turn, () => void>;
}) {
  const [, update] = useReducer(n => n + 1, 0);
  useLayoutEffect(() => {
    if (!turn.pending) return;
    streams.set(turn, update);
    return () => { streams.delete(turn); };
  }, [turn, turn.pending, streams]);
  const { thinking, tools } = appearance;
  const last = turn.parts.at(-1);
  const executing = active && tools !== 'off' && turn.parts.some(part => part.role === 'tool' && part.status === 'running');
  const reasoning = active && !executing && thinking !== 'off' && last?.role === 'thinking';
  const writing = turn.pending && last?.role === 'assistant' && last.text.length > 0;
  return <Stack gap="sm">
    {turn.parts.map((part, index) => {
      if (part.role === 'assistant') return <Markdown key={index} text={part.text} partial={!!turn.pending} />;
      const think = part.role === 'thinking';
      const mode = think ? thinking : tools;
      if (mode === 'off') return null;
      const slot = `${index}:${think ? 'thinking' : part.id}:${mode}`;
      return <ActivityCard key={slot} {...part} turn={turn} slot={slot} mode={mode} current={reasoning && part === last} />;
    })}
    {turn.truncated ? <Status tone="warning">{chat.lengthLimit}</Status>
      : active && !executing && !reasoning && !writing && <GenerationIndicator label={chat.generating} />}
  </Stack>;
}

interface EditorProps {
  turn: Turn; draft: { text: string; error?: string }; restore: boolean;
  onSave(value: string): Promise<void>; onCancel(): void;
}
function Editor({ turn, draft, restore, onSave, onCancel }: EditorProps) {
  const [text, change] = useState(draft.text);
  const [busy, wait] = useState(false);
  return <Stack>
    {!!turn.attachments?.length && <Files files={turn.attachments} />}
    <InlineEditor label={chat.editQuestion} originalValue={turn.question!} value={text} loading={busy} autoFocus={!restore}
      error={draft.error} onValueChange={value => { draft.error = undefined; draft.text = value; change(value); }}
      saveLabel={ui.confirm} cancelLabel={chat.cancel}
      onCancel={onCancel} onSave={async value => {
        draft.error = undefined;
        wait(true);
        try { await onSave(value); } finally { wait(false); }
      }} />
  </Stack>;
}

// Keep a small number of expensive, settled React trees for quick returns.
// Detached roots cannot participate in document searches, layout or focus.
// Reconcile on every activation: the conversation and reading modes can change.
function messageViews(host: HTMLElement, render: Parameters<typeof mountView>[1]) {
  type View = { node: HTMLElement; root: ReturnType<typeof mountView> };
  // Small pages are cheaper to recreate. Bound both the number of live
  // roots and their size, even when a single turn exceeds the page budget.
  const minElements = 1500, maxElements = 5000, maxInactive = 2;
  const recent = new Map<Conversation, View>();
  let current: Conversation | undefined, view: View | undefined;
  function refresh() { if (view) flushSync(view.root.refresh); }
  function select(next?: Conversation) {
    if (current === next) return refresh();
    const cached = next && recent.get(next);
    if (next) recent.delete(next);
    if (view && current) {
      view.node.remove();
      const size = view.node.getElementsByTagName('*').length;
      if (current.turns && !current.sending && current.generation === 'done' && size >= minElements && size <= maxElements) {
        recent.set(current, view);
        if (recent.size > maxInactive) {
          const oldest = recent.keys().next().value!;
          recent.get(oldest)!.root.dispose();
          recent.delete(oldest);
        }
      } else view.root.dispose();
    }
    current = next;
    view = cached;
    if (view) {
      host.append(view.node);
      refresh();
    } else if (next) {
      const node = document.createElement('div');
      host.append(node);
      view = { node, root: mountView(node, render) };
    }
  }
  return { select, refresh };
}

export function mountMessages(host: HTMLElement, appearance: Appearance, quote: (text: string) => void,
  load: (direction: Direction) => void, retry: () => void, rowFor: (turn: Turn) => MessageRow) {
  let item: Conversation | undefined, running = false, compacting = false;
  let first = 0;
  let editor: EditorProps | undefined;
  let revealed: string | undefined;
  const streams = new Map<Turn, () => void>();
  const ids = new WeakMap<Turn, number>();
  let serial = 0;
  function toggleReveal(key: string, event: MouseEvent<HTMLDivElement>) {
    if (window.getSelection()?.toString()) return;
    if ((event.target as HTMLElement).closest('a, button, input, textarea, summary, [role="button"], pre')) return;
    revealed = revealed === key ? undefined : key;
    refresh();
  }
  function page(direction: Direction) {
    const cursor = item?.[direction];
    const failure = item?.failedPages?.[direction];
    const failed = failure && !failure.automatic && failure.cursor === cursor && !(direction === 'before' && first);
    const loading = item?.paging?.direction === direction && !item.paging.automatic;
    return <Row justify="center" wrap>
      {failed && <Status tone="error">{i18n.history.pageFailed(i18n.history[direction])}</Status>}
      <Button variant="ghost" loading={loading} onClick={() => load(direction)}>
        {failed ? chat.retry : i18n.history[direction]}</Button>
    </Row>;
  }
  const render = () => !item ? null : <Stack measure="content" gap="xl">
    {(first > 0 || item.before) && page('before')}
    {!item.turns && (item.loading ? <SkeletonGroup label={chat.loading} rows={['control', 'text', 'text', 'control', 'text']} />
      : <RetryState message={chat.loadFailed} retryLabel={chat.retry} onRetry={retry} />)}
    {item.turns?.slice(first).map((turn, index, list) => {
      if (!ids.has(turn)) ids.set(turn, ++serial);
      const tid = ids.get(turn)!;
      const userKey = `${tid}:user`, replyKey = `${tid}:reply`;
      const props = { row: rowFor(turn), running, archived: !!item!.archived, quote };
      const latest = index === list.length - 1;
      // A pending snapshot can outlive the task until history catches up.
      const active = latest && !item!.after && running && !compacting;
      return <TurnGroup key={tid}>
        {(turn.question || !!turn.attachments?.length) && <div data-message="user" data-anchor={turn.id && turn.id + ':user'}>
          <OutgoingMessage hidden={editor?.turn === turn}><MessageGroup align="end" revealed={revealed === userKey}
            onClick={event => toggleReveal(userKey, event)}>
            {turn.quote && <QuoteBar label={chat.quote} text={turn.quote} />}
            {!!turn.attachments?.length && <Files files={turn.attachments} />}
            {turn.question && <MessageBubble data-searchable="">{turn.question}</MessageBubble>}
            <Actions {...props} />
          </MessageGroup></OutgoingMessage>
          {editor?.turn === turn && <Editor {...editor} />}
        </div>}
        <div data-message="reply" data-anchor={turn.id && turn.id + ':reply'}>
          <MessageGroup persistent={latest} revealed={revealed === replyKey}
            onClick={!latest ? event => toggleReveal(replyKey, event) : undefined}>
            <Answer turn={turn} active={active} appearance={appearance} streams={streams} />
            {!active && !!turn.answer && <Actions {...props} reply />}
          </MessageGroup>
        </div>
      </TurnGroup>;
    })}
    {item.after && !item.sending && page('after')}
  </Stack>;
  const views = messageViews(host, render);
  const { refresh } = views;
  return {
    update(next: Conversation | undefined, start: number) {
      if (next !== item) revealed = undefined;
      first = start;
      item = next;
      compacting = !!item?.compaction;
      running = item?.generation === 'running' || compacting;
      views.select(next);
    },
    refresh,
    stream(turn: Turn) { const update = streams.get(turn); if (update) flushSync(update); },
    edit(next?: EditorProps) { editor = next; refresh(); },
    loading(target: Conversation) { if (target === item) refresh(); },
    setTask(busy: boolean, compact: boolean) {
      if (busy === running && compact === compacting) return;
      running = busy; compacting = compact;
      refresh();
    },
  };
}
