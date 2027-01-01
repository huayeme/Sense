import { Icon, type IconName } from '../atoms/icon.tsx';
import { DirectoryRow, type DirectoryRowProps } from './directory-row.tsx';

export type NavigationRowProps = Pick<DirectoryRowProps, 'settingKey' | 'grouped' | 'current' | 'disabled' | 'onClick' | 'ref'> & {
  label: string;
  icon?: IconName;
  value?: string;
  drillDown?: boolean;
};

export function NavigationRow({ label, icon, value, drillDown = true, ...props }: NavigationRowProps) {
  return <DirectoryRow {...props} title={label} leading={icon && <Icon name={icon} />} meta={value}
    trailing={drillDown ? undefined : null} />;
}
