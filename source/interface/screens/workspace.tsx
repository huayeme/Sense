import type { ViewState } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { FormSection, SettingRow, Surface, Text } from '../ui.ts';

const { workspace: w, unsupported } = i18n;
type Workspace = ViewState['workspace'];

function Packages({ ws }: { ws: Workspace }) {
  if (!ws.packages.length) return null;
  return <Surface variant="group"><FormSection title={w.package}>
    {ws.packages.map(pkg => <SettingRow key={pkg.name} label={pkg.name} compact>
      <Text variant="secondary">{unsupported.action(pkg.managed ? w.uninstall : w.removeSource)}</Text>
    </SettingRow>)}
  </FormSection></Surface>;
}

export function createWorkspaceView(current: Workspace, activeId: () => string | undefined) {
  return { current, activeId, Packages: () => <Packages ws={current} /> };
}
