import type { ReactElement, ReactNode } from 'react';
import { Row, Stack } from '../atoms/layout.tsx';
import { Select, type SelectProps } from '../atoms/select.tsx';

export interface FilterBarProps<Value extends string = string> {
  search: ReactElement;
  filter: SelectProps<Value>;
  actions?: ReactNode;
}

export function FilterBar<Value extends string>({ search, filter, actions }: FilterBarProps<Value>) {
  return (
    <Row wrap align="end">
      <Stack grow>{search}</Stack>
      <Select {...filter} />
      {actions && <Row wrap>{actions}</Row>}
    </Row>
  );
}
