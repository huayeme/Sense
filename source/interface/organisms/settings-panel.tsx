import type { Key, ReactNode, Ref } from 'react';
import { Region } from '../atoms/region.tsx';
import { Surface } from '../atoms/surface.tsx';
import { usePlatform } from '../atoms/theme.tsx';
import { NavigationBar, type NavigationBarProps } from '../molecules/navigation-bar.tsx';
import { SettingsNavigation, type SettingsNavigationProps } from './settings-navigation.tsx';

export interface SettingsPanelProps extends NavigationBarProps {
  navigation?: SettingsNavigationProps;
  navigationRef?: Ref<HTMLDivElement>;
  contentRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
  pages?: readonly { key: Key; ref?: Ref<HTMLDivElement>; children?: ReactNode }[];
}

export function SettingsPanel({
  title, back, close, navigation, navigationRef, contentRef, children, pages = [],
}: SettingsPanelProps) {
  const compact = usePlatform() === 'mobile';
  const top = pages.at(-1);
  const directoryOnly = compact && !!navigation && !navigation.current && !top;
  const showBack = !navigation || !!top || (compact && !directoryOnly);
  const bar = <Region kind="bar"><NavigationBar title={title} back={showBack ? back : undefined} close={close} /></Region>;
  return (
    <Region kind="split">
      {navigation && (
        <Region kind="column" narrow hidden={compact && !directoryOnly}>
          {directoryOnly && bar}
          <Region kind="inset" ref={navigationRef}>
            <Surface variant="base"><SettingsNavigation {...navigation} /></Surface>
          </Region>
        </Region>
      )}
      <Region kind="column" hidden={directoryOnly}>
        {!directoryOnly && bar}
        <Region kind="inset" ref={contentRef} hidden={!!top}>{children}</Region>
        {/* Keep the stack mounted across layout changes so drafts and scroll positions survive. */}
        {pages.map(page => (
          <Region kind="inset" key={page.key} ref={page.ref} hidden={page !== top}>{page.children}</Region>
        ))}
      </Region>
    </Region>
  );
}
