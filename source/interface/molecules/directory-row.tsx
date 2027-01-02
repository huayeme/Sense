import { Button as BaseButton } from '@base-ui/react/button';
import type { ReactNode, Ref } from 'react';
import { Stack } from '../atoms/layout.tsx';
import { OptionRow, SubmenuArrow } from '../atoms/option.tsx';
import { Text } from '../atoms/text.tsx';

export interface DirectoryRowProps {
  title: ReactNode;
  settingKey?: string;
  detail?: ReactNode;
  leading?: ReactNode;
  meta?: string;
  trailing?: ReactNode;
  grouped?: boolean;
  contained?: boolean;
  current?: boolean;
  highlighted?: boolean;
  busy?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
  ref?: Ref<HTMLElement>;
}

export function DirectoryRow({
  title, settingKey, detail, leading, meta, trailing = <SubmenuArrow />, grouped, contained, current, highlighted, busy, disabled, destructive, onClick, ref,
}: DirectoryRowProps) {
  return (
    <BaseButton
      nativeButton={false}
      data-highlighted={highlighted || undefined}
      data-setting-key={settingKey}
      render={<OptionRow action grouped={grouped} contained={contained} destructive={destructive} />}
      aria-current={current ? 'page' : undefined}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={onClick}
      ref={ref}
    >
      {leading}
      <Stack grow gap="xs">
        <Text>{title}</Text>
        {detail && <Text variant="secondary">{detail}</Text>}
      </Stack>
      {meta && <Text variant="caption" nowrap>{meta}</Text>}
      {trailing}
    </BaseButton>
  );
}
