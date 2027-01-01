import { Icon, type IconName } from '../atoms/icon.tsx';
import { OptionCheck } from '../atoms/option.tsx';
import { DirectoryRow, type DirectoryRowProps } from './directory-row.tsx';
import { KeywordHighlight } from './keyword-highlight.tsx';

export type SearchResultItemProps = Pick<DirectoryRowProps, 'meta' | 'highlighted' | 'current' | 'disabled' | 'onClick' | 'ref'> & {
  title: string;
  detail?: string;
  icon?: IconName;
  query?: string;
};

export function SearchResultItem({ title, detail, icon, query = '', current, disabled, ...props }: SearchResultItemProps) {
  return (
    <DirectoryRow
      {...props}
      title={<KeywordHighlight text={title} query={query} />}
      detail={detail && <KeywordHighlight text={detail} query={query} />}
      leading={icon && <Icon name={icon} size="sm" tone="inherit" />}
      trailing={current ? <OptionCheck /> : null}
      current={current}
      disabled={current || disabled}
    />
  );
}
