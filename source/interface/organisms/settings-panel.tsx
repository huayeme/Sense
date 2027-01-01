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
  const showContent = !navigation || !!navigation.current;
  const top = pages.at(-1);
  const showBack = !navigation || !!top || (compact && showContent);
  return (
    <Region kind="column">
      <Region kind="bar"><NavigationBar title={title} back={showBack ? back : undefined} close={close} /></Region>
      <Region kind="split" hidden={!!top}>
        {navigation && (
          <Region kind="inset" narrow ref={navigationRef} hidden={compact && showContent}>
            <Surface variant="base"><SettingsNavigation {...navigation} /></Surface>
          </Region>
        )}
        <Region kind="inset" ref={contentRef} hidden={!showContent}>{children}</Region>
      </Region>
      {/* Keep covered pages mounted so drafts, focus targets and scroll positions survive a return. */}
      {pages.map(page => (
        <Region kind="inset" key={page.key} ref={page.ref} hidden={page !== top}>{page.children}</Region>
      ))}
    </Region>
  );
}
