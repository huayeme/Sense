import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { i18n } from '../i18n/index.ts';
import { deskDrawing } from '../icons/desk.ts';
import { Button, ConversationIndicator, Heading, IllustratedHeader, Image, Region, Row, SkeletonGroup, Stack, Status, Text } from '../ui.ts';
import { mountView } from './screen.tsx';

interface FrameState {
  title: string; empty: boolean; greeting: boolean; waiting: boolean; archived: boolean;
  draft?: { preview: string; error?: string; swap(): void };
  refresh?: { retry(): void; loading: boolean; disabled: boolean };
}
export function mountFrame(app: HTMLElement, state: FrameState, search: () => void) {
  const side = createRef<HTMLDivElement>(), pane = createRef<HTMLDivElement>(), shade = createRef<HTMLDivElement>();
  const body = createRef<HTMLDivElement>(), expand = createRef<HTMLButtonElement>();
  const timeline = createRef<HTMLDivElement>(), home = createRef<HTMLDivElement>(), foot = createRef<HTMLDivElement>();
  const { chat } = i18n;
  let compacting = false;
  const view = mountView(app, () => {
    const { title, empty, greeting, waiting, draft, refresh } = state;
    const base = title.replace(chat.branchSuffix, '');
    return <Region kind="split">
      <Region kind="rail" role="complementary" ref={side} />
      <Region kind="shade" ref={shade} />
      <Region kind="column" ref={pane}>
        <Region kind="bar"><Row>
          <Button ref={expand} variant="ghost" icon="sidebar" title={chat.expandSidebar} aria-label={chat.expandSidebar} />
          <Stack grow>{!waiting && !empty && <Row gap="xs">
            <Row gap="none">
              <Heading level={2} variant="subtitle" truncate>{base}</Heading>
              {base !== title && <Text variant="secondary">{title.slice(base.length)}</Text>}
            </Row>
            {compacting && <ConversationIndicator status="compacting" />}
          </Row>}</Stack>
          {refresh && <Button variant="ghost" icon="refresh" loading={refresh.loading} disabled={refresh.disabled}
            onClick={refresh.retry}>{i18n.history.refreshFailed}</Button>}
          <Button variant="ghost" icon="search" title={i18n.search.global} aria-label={i18n.search.global}
            aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={search} />
        </Row></Region>
        <Region kind="inset" centered={empty || waiting} fade={!empty && !waiting} ref={body}>
          {waiting && <Stack measure="content"><SkeletonGroup label={chat.loading} rows={['text', 'control']} /></Stack>}
          <div hidden={waiting || !empty}>
            {greeting && <Stack measure="content"><IllustratedHeader illustration={<Image src={deskDrawing} alt="" loading="eager" />}>
              <Heading level={2} variant="display">{chat.greeting}</Heading>
            </IllustratedHeader></Stack>}
            <div ref={home} />
          </div>
          <div hidden={waiting || empty} ref={timeline} />
        </Region>
        <Region kind="dock" hidden={waiting || empty || state.archived}>
          {draft && <Stack measure="content"><Row aria-live="polite" justify="between">
            <Stack grow gap="xs">
              {draft.error && <Status tone="error">{draft.error}</Status>}
              <Text variant="secondary" truncate>{draft.preview}</Text>
            </Stack>
            <Button variant="ghost" onClick={draft.swap}>{chat.switchDraft}</Button>
          </Row></Stack>}
          <div ref={foot} />
        </Region>
      </Region>
    </Region>;
  }, true);
  return { side: side.current!, pane: pane.current!, shade: shade.current!, body: body.current!, expand: expand.current!,
    timeline: timeline.current!, home: home.current!, foot: foot.current!,
    setCompacting(value: boolean) {
      if (compacting === value) return;
      compacting = value;
      flushSync(view.refresh);
    },
    update(next: Partial<FrameState>) { Object.assign(state, next); flushSync(view.refresh); } };
}
