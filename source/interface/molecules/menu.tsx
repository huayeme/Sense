import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Fragment, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MenuPage, OptionCheck, OptionLabel, OptionRow, Shortcut, SubmenuArrow } from '../atoms/option.tsx';
import { Separator } from '../atoms/separator.tsx';
import { Surface, useAnchoredPopup } from '../atoms/surface.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';
import { Icon, type IconName } from '../atoms/icon.tsx';
import { i18n } from '../i18n/index.ts';

export type MenuItem = {
  id: string;
  label: string;
  group?: string;
  icon?: IconName;
  selected?: boolean;
  disabled?: boolean;
} & (
  | { items: readonly MenuItem[]; onSelect?: never; shortcut?: never; destructive?: never }
  | { items?: never; onSelect: () => void; shortcut?: string; destructive?: boolean }
  | { disabled: true; items?: never; onSelect?: never; shortcut?: never; destructive?: boolean }
);

export interface MenuProps {
  trigger: ButtonTrigger;
  side?: 'top' | 'bottom';
  kind?: 'action' | 'picker';
  items: readonly MenuItem[];
}

export function Menu({ trigger, items, side, kind = 'action' }: MenuProps) {
  const disabled = !items.length || trigger.props.disabled || trigger.props.loading;
  const actions = useRef<BaseMenu.Root.Actions>(null);
  const [anchor, setAnchor] = useState<Element>();
  const { container, positioner } = useAnchoredPopup();
  useLayoutEffect(() => {
    if (!anchor) return;
    // A responsive host may hide its trigger without unmounting the menu.
    const observer = new ResizeObserver(() => {
      if (!anchor.getClientRects().length) actions.current?.close();
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchor]);
  return (
    <BaseMenu.Root disabled={disabled} actionsRef={actions}
      onOpenChange={(open, details) => setAnchor(open ? details.trigger : undefined)}>
      <BaseMenu.Trigger disabled={disabled} render={triggerElement(trigger, disabled ? 'disabled' : 'button')} />
      <BaseMenu.Portal container={container}>
        <BaseMenu.Positioner {...positioner} side={side} align="center">
          <MenuPopup items={items} kind={kind} />
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

function matchesShortcut(event: KeyboardEvent, shortcut: string) {
  const keys = shortcut.toLowerCase().split('+').map(key => key.trim());
  return keys.pop() === event.key.toLowerCase()
    && keys.every(key => ['control', 'ctrl', 'alt', 'shift', 'meta'].includes(key))
    && (keys.includes('control') || keys.includes('ctrl')) === event.ctrlKey
    && keys.includes('alt') === event.altKey
    && keys.includes('shift') === event.shiftKey
    && keys.includes('meta') === event.metaKey;
}

type Step = { id: string; scrollTop: number };

// Mounted inside the portal so every opening starts at the root. Resolve ids
// against current props rather than retaining old labels or action callbacks.
function MenuPopup({ items, kind }: Pick<MenuProps, 'items' | 'kind'>) {
  const [path, setPath] = useState<Step[]>([]);
  const [motion, setMotion] = useState<'forward' | 'back'>();
  const actions = useRef(new Map<string, HTMLElement>());
  const page = useRef<HTMLDivElement>(null);
  const previous = useRef(path);
  const paged = items.some(item => item.items);
  let current = items;
  let title: string | undefined;
  let depth = 0;
  for (const { id } of path) {
    const entry = current.find(item => item.id === id);
    if (!entry?.items?.length || entry.disabled) break;
    current = entry.items;
    title = entry.label;
    depth++;
  }
  useLayoutEffect(() => {
    if (depth < path.length) {
      setPath(path.slice(0, depth));
      return;
    }
    if (previous.current === path) return;
    const from = previous.current[depth];
    previous.current = path;
    // Wait for Base UI to register the new items before moving focus. The
    // previous active index can otherwise scroll an unrelated row into view.
    const target = (from && actions.current.get(from.id)) ?? actions.current.values().next().value;
    const area = page.current;
    queueMicrotask(() => {
      if (!area?.isConnected || !target || !area.contains(target)) return;
      target.focus({ preventScroll: true });
      area.scrollTop = from?.scrollTop ?? 0;
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }, [path, depth]);

  function forward(id: string) {
    if (!page.current) return;
    setMotion('forward');
    setPath([...path, { id, scrollTop: page.current.scrollTop }]);
  }

  function back() {
    setMotion('back');
    setPath(path.slice(0, -1));
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    // A held activation key must not select an action on the next page.
    if (paged && event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const rtl = paged && event.currentTarget.matches(':dir(rtl)');
    if (depth && plain && (event.key === 'Escape' || event.key === (rtl ? 'ArrowRight' : 'ArrowLeft'))) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) back();
      return;
    }
    const enter = paged && plain && event.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const item = current.find(entry => !entry.disabled && (enter
      ? entry.items?.length && actions.current.get(entry.id) === event.target
      : entry.shortcut && matchesShortcut(event, entry.shortcut)));
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) actions.current.get(item.id)?.click();
  }

  function rows(entries: readonly MenuItem[], sizing = false) {
    return entries.map((item, index) => {
      const content = <>
        {item.icon && <Icon name={item.icon} size="sm" tone="inherit" />}
        <OptionLabel>{item.label}</OptionLabel>
        {item.items ? <SubmenuArrow /> : item.selected && <OptionCheck />}
        {item.shortcut && <Shortcut>{item.shortcut}</Shortcut>}
      </>;
      return <Fragment key={item.id}>
        {index > 0 && entries[index - 1].group !== item.group && <Separator inset />}
        {sizing ? (
          <OptionRow action role="menuitem" destructive={item.destructive}>{content}</OptionRow>
        ) : (
          <BaseMenu.Item
            render={<OptionRow action destructive={item.destructive} />}
            ref={element => {
              if (element) actions.current.set(item.id, element);
              else actions.current.delete(item.id);
            }}
            label={item.label}
            disabled={item.disabled || item.items?.length === 0}
            data-selected={item.selected || undefined}
            aria-keyshortcuts={item.shortcut}
            aria-haspopup={item.items ? 'menu' : undefined}
            closeOnClick={!item.items}
            onClick={item.items ? () => forward(item.id) : item.onSelect}
          >{content}</BaseMenu.Item>
        )}
      </Fragment>;
    });
  }

  return <BaseMenu.Popup render={<Surface variant={kind === 'picker' ? 'picker' : 'menu'} />}
    aria-label={title} data-paged={paged || undefined} onKeyDownCapture={handleKey}>
    {/* Keep intrinsic sizing responsive without registering hidden Base UI actions. */}
    {depth > 0 && <MenuPage inert>{rows(items, true)}</MenuPage>}
    {paged ? <MenuPage key={depth} ref={page} data-nested={depth > 0 || undefined} data-motion={motion}>
      {title && <>
        <BaseMenu.Item closeOnClick={false} render={<OptionRow action />} onClick={back}
          aria-label={i18n.ui.withMeta(i18n.ui.back, title)} label={i18n.ui.back}>
          <SubmenuArrow back />
          <OptionLabel>{title}</OptionLabel>
        </BaseMenu.Item>
        <Separator inset />
      </>}
      {rows(current)}
    </MenuPage> : rows(items)}
  </BaseMenu.Popup>;
}
