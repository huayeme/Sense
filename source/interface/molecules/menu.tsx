import { Menu as BaseMenu } from '@base-ui/react/menu';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { OptionCheck, OptionLabel, OptionRow, Shortcut, SubmenuArrow } from '../atoms/option.tsx';
import { Surface, useAnchoredPopup } from '../atoms/surface.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';
import { Icon, type IconName } from '../atoms/icon.tsx';

export type MenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  selected?: boolean;
  disabled?: boolean;
} & (
  | { items: readonly MenuItem[]; onSelect?: never; shortcut?: never; destructive?: never }
  | { items?: never; onSelect: () => void; shortcut?: string; destructive?: boolean }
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
      <MenuPopup items={items} side={side} kind={kind} />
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

function MenuPopup({ items, side, kind = 'action' }: Pick<MenuProps, 'items' | 'side' | 'kind'>) {
  const { container, positioner } = useAnchoredPopup();
  const actions = useRef(new Map<string, HTMLElement>());

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing ||
        !event.currentTarget.contains(event.target as Node)) return;
    const item = items.find(entry => !entry.disabled && entry.shortcut && matchesShortcut(event, entry.shortcut));
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    actions.current.get(item.id)?.click();
  }

  const picker = kind === 'picker';
  return (
    <BaseMenu.Portal container={container}>
      <BaseMenu.Positioner {...positioner} side={side} align="center">
        <BaseMenu.Popup render={<Surface variant={picker ? 'picker' : 'menu'} />} onKeyDownCapture={handleShortcut}>
          {items.map(item => {
            const content = (
              <>
                {item.icon && <Icon name={item.icon} size="sm" tone="inherit" />}
                <OptionLabel>{item.label}</OptionLabel>
              </>
            );
            if (item.items) {
              return (
                <BaseMenu.SubmenuRoot key={item.id} closeParentOnEsc={false}>
                  <BaseMenu.SubmenuTrigger render={<OptionRow action />} label={item.label} disabled={item.disabled || !item.items.length}>
                    {content}
                    <SubmenuArrow />
                  </BaseMenu.SubmenuTrigger>
                  <MenuPopup items={item.items} />
                </BaseMenu.SubmenuRoot>
              );
            }
            return (
              <BaseMenu.Item
                render={<OptionRow action destructive={item.destructive} />}
                key={item.id}
                ref={element => {
                  if (element) actions.current.set(item.id, element);
                  else actions.current.delete(item.id);
                }}
                label={item.label}
                disabled={item.disabled}
                data-selected={item.selected || undefined}
                aria-keyshortcuts={item.shortcut}
                onClick={item.onSelect}
              >
                {content}
                {item.selected && <OptionCheck />}
                {item.shortcut && <Shortcut>{item.shortcut}</Shortcut>}
              </BaseMenu.Item>
            );
          })}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}
