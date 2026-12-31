import { Menu as BaseMenu } from '@base-ui/react/menu';
import { useRef, type KeyboardEvent } from 'react';
import { menuParts } from './styles/menu.ts';
import { usePortalContainer } from '../styles/theme.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';
import { Icon, type IconName } from '../atoms/icon.tsx';

export type MenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  disabled?: boolean;
} & (
  | { items: readonly MenuItem[]; onSelect?: never; shortcut?: never; destructive?: never }
  | { items?: never; onSelect: () => void; shortcut?: string; destructive?: boolean }
);

export interface MenuProps {
  trigger: ButtonTrigger;
  items: readonly MenuItem[];
}

export function Menu({ trigger, items }: MenuProps) {
  const disabled = !items.length || trigger.props.disabled || trigger.props.loading;
  return (
    <BaseMenu.Root disabled={disabled}>
      <BaseMenu.Trigger disabled={disabled} render={triggerElement(trigger, disabled ? 'disabled' : 'button')} />
      <MenuPopup items={items} />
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

function MenuPopup({ items }: Pick<MenuProps, 'items'>) {
  const container = usePortalContainer();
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

  return (
    <BaseMenu.Portal container={container}>
      <BaseMenu.Positioner {...menuParts.positioner} align="start">
        <BaseMenu.Popup {...menuParts.popup} onKeyDownCapture={handleShortcut}>
          {items.map(item => {
            const content = (
              <>
                {item.icon && <Icon name={item.icon} tone="inherit" />}
                <span {...menuParts.label}>{item.label}</span>
              </>
            );
            if (item.items) {
              return (
                <BaseMenu.SubmenuRoot key={item.id} closeParentOnEsc={false}>
                  <BaseMenu.SubmenuTrigger {...menuParts.item} label={item.label} disabled={item.disabled || !item.items.length}>
                    {content}
                    <span {...menuParts.arrow}><Icon name="chevronRight" size="sm" tone="inherit" /></span>
                  </BaseMenu.SubmenuTrigger>
                  <MenuPopup items={item.items} />
                </BaseMenu.SubmenuRoot>
              );
            }
            return (
              <BaseMenu.Item
                {...menuParts.item}
                key={item.id}
                ref={element => {
                  if (element) actions.current.set(item.id, element);
                  else actions.current.delete(item.id);
                }}
                label={item.label}
                disabled={item.disabled}
                data-destructive={item.destructive || undefined}
                aria-keyshortcuts={item.shortcut}
                onClick={item.onSelect}
              >
                {content}
                {item.shortcut && <kbd {...menuParts.shortcut} aria-hidden="true">{item.shortcut}</kbd>}
              </BaseMenu.Item>
            );
          })}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}
