import { useState } from 'react';
import type { Actions, ViewState } from '../index.ts';
import type { Modal } from './navigation.tsx';
import type { openConfirmDialog } from './feedback.tsx';
import { i18n } from '../i18n/index.ts';
import { Button, EmptyState, FormSection, Input, Row, SettingRow, Stack, Surface } from '../ui.ts';
import { mountView } from './screen.tsx';
import { Resources } from './resources.tsx';
import { Mcp } from './mcp.tsx';

const { workspace: w, chat, unsupported } = i18n;
type Workspace = ViewState['workspace'];
type Controls = { confirm: typeof openConfirmDialog; unavailable(action: string): void };

function directoryKey(dir: string) {
  const path = dir.replaceAll('\\', '/').replace(/\/+$/, '') || '/';
  return /^[a-z]:/i.test(path) ? path.toLowerCase() : path;
}

function SwitchWorkspace({ current, unavailable }: { current: Workspace } & Pick<Controls, 'unavailable'>) {
  const [path, setPath] = useState('');
  const dir = path.trim();
  const disabled = !dir || directoryKey(dir) === directoryKey(current.dir);
  return <Stack measure="form" gap="section">
    <Surface variant="group">
      <form onSubmit={event => { event.preventDefault(); if (!disabled) unavailable(w.switchWorkspace); }}>
        <Stack gap="md">
          <Input label={w.path} autoComplete="off" placeholder={w.enterPath} value={path} onValueChange={setPath} />
          <Row justify="end" wrap>
            <Button icon="star" disabled={!dir} onClick={() => unavailable(unsupported.favoriteWorkspace)}>{chat.favorite}</Button>
            <Button type="submit" variant="primary" disabled={disabled}>{w.switch}</Button>
          </Row>
        </Stack>
      </form>
    </Surface>
    <Surface variant="group"><FormSection title={w.favorites}><EmptyState title={w.noFavorites} /></FormSection></Surface>
  </Stack>;
}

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
    if (page !== 'switch' && page !== 'resources' && page !== 'mcp') return;
    const id = activeId();
    let view: ReturnType<typeof mountView>;
    modal.pushSubpage({
      title: page === 'switch' ? w.switchWorkspace : page === 'mcp' ? i18n.mcp.title : w.extensions,
      render(body) {
        view = mountView(body, () => <Stack gap="section">
          {page === 'switch' ? <SwitchWorkspace current={current} unavailable={controls.unavailable} />
            : page === 'mcp' ? <Mcp actions={actions} id={id} confirm={controls.confirm} />
            : <><Resources actions={actions} id={id} /><Packages ws={current} {...controls} /></>}
        </Stack>);
      },
      onBack() { view.dispose(); },
    });
  }
  return { current, open };
}
