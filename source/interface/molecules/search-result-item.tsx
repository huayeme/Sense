import { Icon, type IconName } from '../atoms/icon.tsx';
import { OptionCheck } from '../atoms/option.tsx';
import { DirectoryRow, type DirectoryRowProps } from './directory-row.tsx';
import { ConversationIndicator, type ConversationStatus } from './conversation-indicator.tsx';
import { KeywordHighlight } from './keyword-highlight.tsx';

export type SearchResultItemProps = Pick<DirectoryRowProps, 'meta' | 'highlighted' | 'current' | 'disabled' | 'onClick' | 'ref'> & {
  title: string;
  detail?: string;
  icon?: IconName;
  query?: string;
  status?: ConversationStatus;
  loading?: boolean;
};

export function SearchResultItem({ title, detail, icon, query = '', current, disabled, meta, status, loading, ...props }: SearchResultItemProps) {
  const indicator = loading ? 'loading' : status;
  return (
    <DirectoryRow
      {...props}
      title={<KeywordHighlight text={title} query={query} />}
      detail={detail && <KeywordHighlight text={detail} query={query} />}
      leading={icon && <Icon name={icon} size="sm" tone="inherit" />}
      busy={loading} meta={indicator ? undefined : meta}
      trailing={current ? <OptionCheck /> : !indicator && meta ? null : <ConversationIndicator status={indicator} />}
      current={current}
      disabled={current || disabled}
    />
  );
}
