import { createElement, memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, CodeBlock, CodeCard, CopyButton, ImagePreview, Link, Picture, Prose, Region, Row, Stack, Status, Text } from '../ui.ts';
import { i18n } from '../i18n/index.ts';
import { renderMarkdown, tableText } from '../markdown/parse.ts';
import { diagramImage } from '../markdown/diagram.ts';

const labels = i18n.markdown;
const copy = { copiedLabel: labels.copied, failedLabel: i18n.errors.copyFailed };
function Media({ src, alt, width, diagram }: { src: string; alt: string; width?: number; diagram?: boolean }) {
  const [open, show] = useState(false);
  const [state, set] = useState(src.startsWith('data:') ? 'ready' : 'idle');
  async function load() {
    const image = new Image();
    image.referrerPolicy = 'no-referrer'; image.src = src; set('loading');
    try { await image.decode(); set('ready'); } catch { set('failed'); }
  }
  if (state !== 'ready') {
    const label = state === 'failed' ? labels.retry : state === 'loading' ? labels.loading : labels.loadImage;
    return <Button icon="image" loading={state === 'loading'} title={alt} onClick={load}>{i18n.ui.withMeta(label, new URL(src).host)}</Button>;
  }
  return <>
    <Picture src={src} alt={alt} diagram={diagram} width={width} label={i18n.ui.zoom(alt)} onClick={() => show(true)} />
    {open && <ImagePreview open onOpenChange={show} src={src} alt={alt} diagram={diagram} title={labels.viewer}
      closeLabel={i18n.ui.closeImage} zoomLabel={(large, scale) => i18n.ui.withMeta(large ? labels.zoomed : labels.fit, `${scale}%`)} />}
  </>;
}

type Drawing = Awaited<ReturnType<typeof diagramImage>>;
function Diagram({ drawing, text }: { drawing: NonNullable<Drawing>; text: string }) {
  const area = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(0);
  const [alternate, choose] = useState<Drawing>();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width));
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  const narrow = width > 0 && width < drawing.width * 0.875;
  useEffect(() => {
    if (!narrow || alternate !== undefined) return;
    const vertical = text.replace(/^(\s*(?:flowchart|graph)\s+)(LR|RL)\b/, (_, start, dir) => start + (dir === 'LR' ? 'TB' : 'BT'));
    if (vertical !== text) void diagramImage(vertical).then(choose);
  }, [narrow, text, alternate]);
  const image = narrow && alternate && alternate.width < drawing.width ? alternate : drawing;
  return <Region kind="scroll" limited ref={area}><Media src={image.src} diagram alt={labels.diagram}
    width={Math.min(image.width, Math.max(width, Math.ceil(image.width * 0.875)))} /></Region>;
}

function Listing({ text, language, markup, diagram }: { text: string; language: string; markup: string; diagram: boolean }) {
  const [wrap, toggle] = useState(true);
  const [expanded, expand] = useState(false);
  const [lines, measure] = useState(0);
  const [drawing, draw] = useState<Drawing>();
  const [source, show] = useState(false);
  const visible = !!drawing && !source;
  useEffect(() => {
    if (!diagram) return;
    let active = true;
    void diagramImage(text).then(image => { if (active) draw(image); });
    return () => { active = false; };
  }, [diagram, text]);
  return <Stack gap="xs">
    <CodeCard header={<><Text variant="caption" truncate>{language}</Text><Row gap="xs">
      {!visible && <Button variant="ghost" size="xs" icon="wrap" aria-label={wrap ? labels.nowrap : labels.wrap} onClick={() => toggle(!wrap)} />}
      {drawing && <Button variant="ghost" size="xs" icon={visible ? 'code' : 'image'} aria-label={visible ? labels.source : labels.showDiagram} onClick={() => show(!source)} />}
      <CopyButton size="xs" text={text} copyLabel={i18n.chat.copyCode} {...copy} />
    </Row></>}>
      {drawing === null && <Status tone="error">{labels.diagramFailed}</Status>}
      {drawing && visible ? <Diagram drawing={drawing} text={text} /> : <CodeBlock markup={markup} wrap={wrap} folded={lines > 14 && !expanded} onMeasure={measure} />}
    </CodeCard>
    {!visible && lines > 14 && <Button icon={expanded ? 'chevronUp' : 'chevronDown'} variant="ghost" onClick={event => {
      if (expanded) event.currentTarget.parentElement?.scrollIntoView({ block: 'start' });
      expand(!expanded);
    }}>{expanded ? labels.collapse : labels.expand(lines)}</Button>}
  </Stack>;
}

// Only the sanitized parser output enters the template. Preserve KaTeX and highlight.js markup verbatim.
function nodes(parent: ParentNode, partial: boolean): ReactNode {
  return Array.from(parent.childNodes, (node, key): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof HTMLElement)) return null;
    const { src, alt, language } = node.dataset;
    if (src) return <Media key={src + key} src={src} alt={alt ?? ''} />;
    if (language && node.firstElementChild) return <Listing key={key} text={node.textContent} language={language}
      markup={node.firstElementChild.innerHTML} diagram={!partial && node.hasAttribute('data-diagram')} />;
    const tag = node.localName;
    if (node instanceof HTMLTableElement) return <Stack key={key} gap="xs">
      <Row justify="end"><CopyButton size="xs" text={tableText(node)} copyLabel={labels.copyTable} {...copy} /></Row>
      <Region kind="scroll"><table>{nodes(node, partial)}</table></Region>
    </Stack>;
    if (tag === 'input') return <Checkbox key={key} inline disabled checked={node.hasAttribute('checked')}
      aria-label={node.parentElement?.textContent?.trim() || labels.task} />;
    if (tag === 'a') {
      const href = node.getAttribute('href');
      const children = nodes(node, partial);
      if (!href) return children;
      return <Link key={key} href={href} target={node.getAttribute('target') === '_blank' ? '_blank' : undefined}
        title={node.title || undefined} id={node.id || undefined} aria-label={node.getAttribute('aria-label') ?? undefined}
        aria-describedby={node.getAttribute('aria-describedby') ?? undefined}>{children}</Link>;
    }
    const props: Record<string, unknown> = { key };
    for (const name of ['id', 'title', 'start', 'align', 'aria-label', 'aria-describedby']) {
      if (node.hasAttribute(name)) props[name] = node.getAttribute(name);
    }
    if (node.className) props.className = node.className;
    if (!node.childNodes.length) return createElement(tag, props);
    if (!node.querySelector('[data-language], [data-src], table, input, a')) {
      return createElement(tag, { ...props, dangerouslySetInnerHTML: { __html: node.innerHTML } });
    }
    return createElement(tag, props, nodes(node, partial));
  });
}
let serial = 0;
export const Markdown = memo(function Markdown({ text, partial }: { text: string; partial: boolean }) {
  const [id] = useState(() => ++serial);
  const template = document.createElement('template');
  template.innerHTML = renderMarkdown(text, id, partial);
  return <div data-searchable=""><Prose>{nodes(template.content, partial)}</Prose></div>;
});
