import { createRef } from 'react';
import { flushSync } from 'react-dom';
import type { SessionUsage } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { deskDrawing } from '../icons/desk.ts';
import { Button, Heading, IllustratedHeader, Image, Popover, Region, Row, SkeletonGroup, Stack, Text } from '../ui.ts';
import { mountView } from './screen.tsx';

const number = new Intl.NumberFormat(i18n.app.locale);
const dollars = new Intl.NumberFormat(i18n.app.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
const percent = new Intl.NumberFormat(i18n.app.locale, { maximumFractionDigits: 2 });

function Usage({ usage }: { usage: SessionUsage }) {
  const labels = i18n.usage;
  const { contextUsage: context, tokens, cost } = usage;
  const ratio = context?.percent == null ? '' : `${percent.format(context.percent)}%`;
  const used = context?.tokens == null ? labels.unknown : number.format(context.tokens);
  const rows = [
    [labels.context, context ? `${used} / ${number.format(context.contextWindow)}` : used],
    [labels.input, number.format(tokens.input)],
    [i18n.models.cacheRead, number.format(tokens.cacheRead)],
    [i18n.models.cacheWrite, number.format(tokens.cacheWrite)],
    [i18n.models.outputPrice, number.format(tokens.output)],
    [labels.total, number.format(tokens.total)],
    [labels.cost, dollars.format(cost)],
  ];
  return <Popover title={labels.title} align="end" trigger={<Button variant="ghost" icon="cpu" title={labels.title}
    aria-label={`${labels.title} ${ratio}`.trim()}>{ratio || labels.title}</Button>}>
    {rows.map(([label, value]) => <Row key={label} justify="between">
      <Text variant="secondary">{label}</Text><Text>{value}</Text>
    </Row>)}
    <Text variant="caption">{labels.note}</Text>
  </Popover>;
}

interface FrameState {
  title: string; usage?: SessionUsage; empty: boolean; greeting: boolean; waiting: boolean; archived: boolean;
  draft?: { preview: string; swap(): void };
}
export function mountFrame(app: HTMLElement, state: FrameState, search: () => void) {
  const side = createRef<HTMLDivElement>(), pane = createRef<HTMLDivElement>(), shade = createRef<HTMLDivElement>();
  const body = createRef<HTMLDivElement>(), expand = createRef<HTMLButtonElement>();
  const timeline = createRef<HTMLDivElement>(), home = createRef<HTMLDivElement>(), foot = createRef<HTMLDivElement>();
  const { chat } = i18n;
  const view = mountView(app, () => {
    const { title, empty, greeting, waiting, usage, draft } = state;
    const base = title.replace(chat.branchSuffix, '');
    return <Region kind="split">
      <Region kind="rail" role="complementary" ref={side} />
      <Region kind="shade" ref={shade} />
      <Region kind="column" ref={pane}>
        <Region kind="bar"><Row>
          <Button ref={expand} variant="ghost" icon="sidebar" title={chat.expandSidebar} aria-label={chat.expandSidebar} />
          <Stack grow>{!waiting && !empty && <Row gap="none"><Heading level={2} variant="subtitle" truncate>{base}</Heading>
            {base !== title && <Text variant="secondary">{title.slice(base.length)}</Text>}</Row>}</Stack>
          {usage && <Usage usage={usage} />}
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
            <Text variant="secondary" truncate>{draft.preview}</Text>
            <Button variant="ghost" onClick={draft.swap}>{chat.switchDraft}</Button>
          </Row></Stack>}
          <div ref={foot} />
        </Region>
      </Region>
    </Region>;
  }, true);
  return { side: side.current!, pane: pane.current!, shade: shade.current!, body: body.current!, expand: expand.current!,
    timeline: timeline.current!, home: home.current!, foot: foot.current!,
    update(next: Partial<FrameState>) { Object.assign(state, next); flushSync(view.refresh); } };
}
