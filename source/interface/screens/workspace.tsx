import type { Actions, ViewState } from '../index.ts';
import type { Modal } from './navigation.tsx';
import type { openConfirmDialog } from './feedback.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, FormSection, SettingRow, Stack, Surface } from '../ui.ts';
import { mountView } from './screen.tsx';
import { Resources } from './resources.tsx';
import { Mcp } from './mcp.tsx';

const { workspace: w, unsupported } = i18n;
type Workspace = ViewState['workspace'];
type Controls = { confirm: typeof openConfirmDialog; unavailable(action: string): void };

function Packages({ ws, confirm, unavailable }: Controls & { ws: Workspace }) {
  if (!ws.packages.length) return null;
  return <Surface variant="group"><FormSection title={w.package}>
    {ws.packages.map(pkg => {
      const action = pkg.managed ? w.uninstall : w.removeSource;
      return <SettingRow key={pkg.name} label={pkg.name} compact>
        <Button variant="destructive" disabled={ws.policy !== 'trust'} onClick={() => confirm({
          tone: pkg.managed ? 'danger' : 'destructive', action, title: w.confirmAction(action, pkg.name),
          description: pkg.managed ? w.uninstallWarning : w.removeWarning,
          onConfirm: () => unavailable(pkg.managed ? unsupported.uninstall : action),
        })}>{action}</Button>
      </SettingRow>;
    })}
  </FormSection></Surface>;
}

export function createWorkspaceView(current: Workspace, actions: Actions, activeId: () => string | undefined, controls: Controls) {
  function open(page: string, modal: Modal) {
    if (page !== 'resources' && page !== 'mcp') return;
    const id = activeId();
    let view: ReturnType<typeof mountView>;
    const guard = { dirty: false };
    modal.pushSubpage({
      guard, title: page === 'mcp' ? i18n.mcp.title : w.extensions,
      render(body, { canDiscard }) {
        view = mountView(body, () => <Stack gap="section">
          {page === 'mcp' ? <Mcp actions={actions} id={id} guard={guard} confirm={controls.confirm} canDiscard={canDiscard} />
            : <><Resources actions={actions} id={id} guard={guard} /><Packages ws={current} {...controls} /></>}
        </Stack>);
      },
      onBack() { view.dispose(); },
    });
  }
  return { current, open };
}
