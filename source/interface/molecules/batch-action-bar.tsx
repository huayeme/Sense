import { Button } from '../atoms/button.tsx';
import { Checkbox } from '../atoms/checkbox.tsx';
import { Row } from '../atoms/layout.tsx';
import { Status } from '../atoms/status.tsx';
import { Menu, type MenuItem } from './menu.tsx';

export type BatchAction = {
  id: string;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
} & ({ items: readonly MenuItem[]; onClick?: never } | { items?: never; onClick: () => void }
  | { disabled: true; items?: never; onClick?: never });

export interface BatchActionBarProps {
  visibleCount: number;
  selectedCount: number;
  visibleSelectedCount?: number;
  selectAllLabel: string;
  selectionLabel: (selected: number, hidden: number) => string;
  onSelectAll: (checked: boolean) => void;
  actions: readonly BatchAction[];
}

export function BatchActionBar({
  visibleCount, selectedCount, visibleSelectedCount = selectedCount, selectAllLabel, selectionLabel, onSelectAll, actions,
}: BatchActionBarProps) {
  const busy = actions.some(action => action.loading);
  return (
    <Row justify="between" wrap>
      <Row wrap>
        <Checkbox
          label={selectAllLabel}
          checked={visibleCount > 0 && visibleSelectedCount === visibleCount}
          indeterminate={visibleSelectedCount > 0 && visibleSelectedCount < visibleCount}
          disabled={busy || !visibleCount}
          onCheckedChange={onSelectAll}
        />
        <Status>{selectionLabel(selectedCount, selectedCount - visibleSelectedCount)}</Status>
      </Row>
      <Row wrap>
        {actions.map(action => action.items ? (
          <Menu key={action.id} items={action.items} trigger={<Button disabled={!selectedCount || busy || action.disabled}>{action.label}</Button>} />
        ) : (
          <Button
            key={action.id}
            variant={action.destructive ? 'destructive' : 'secondary'}
            disabled={!selectedCount || busy || action.disabled}
            loading={action.loading}
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ))}
      </Row>
    </Row>
  );
}
