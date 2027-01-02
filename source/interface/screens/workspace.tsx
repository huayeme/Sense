import type { ViewState } from '../index.ts';
import type { openConfirmDialog } from './feedback.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, FormSection, SettingRow, Surface } from '../ui.ts';

const { workspace: w, unsupported } = i18n;
type Workspace = ViewState['workspace'];
type Controls = { confirm: typeof openConfirmDialog; unavailable(action: string): void };

function Packages({ ws, confirm, unavailable }: Controls & { ws: Workspace }) {
  if (!ws.packages.length) return null;
  return <Surface variant="group"><FormSection title={w.package}>
    {ws.packages.map(pkg => {
      const action = pkg.managed ? w.uninstall : w.removeSource;
      return <SettingRow key={pkg.name} label={pkg.name} compact>
        <Button variant="destructive" disabled={!ws.projectTrusted} onClick={() => confirm({
          tone: pkg.managed ? 'danger' : 'destructive', action, title: w.confirmAction(action, pkg.name),
          description: pkg.managed ? w.uninstallWarning : w.removeWarning,
          onConfirm: () => unavailable(pkg.managed ? unsupported.uninstall : action),
        })}>{action}</Button>
      </SettingRow>;
    })}
  </FormSection></Surface>;
}

export function createWorkspaceView(current: Workspace, activeId: () => string | undefined, controls: Controls) {
  return { current, activeId, Packages: () => <Packages ws={current} {...controls} /> };
}
