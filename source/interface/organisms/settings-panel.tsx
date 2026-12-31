import type { ReactNode } from 'react';
import { Heading } from '../atoms/heading.tsx';
import { Stack } from '../atoms/layout.tsx';
import { ScrollArea } from '../atoms/scroll-area.tsx';
import { NavigationBar, type NavigationBarProps } from '../molecules/navigation-bar.tsx';

export interface SettingsPanelProps extends NavigationBarProps {
  summary?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function SettingsPanel({ title, back, close, summary, children, footer }: SettingsPanelProps) {
  return (
    <Stack gap="lg">
      {back || close
        ? <NavigationBar title={title} back={back} close={close} />
        : <Heading level={2}>{title}</Heading>}
      <ScrollArea aria-label={title}>
        <Stack gap="section">
          {summary}
          {children}
        </Stack>
      </ScrollArea>
      {footer}
    </Stack>
  );
}
