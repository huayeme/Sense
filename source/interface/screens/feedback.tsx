import { useState, type ReactNode } from 'react';
import { createToastManager, Dialog, Status, Toast, type ToastMessage } from '../ui.ts';
import { mountOverlay } from './screen.tsx';
import { i18n } from '../i18n/index.ts';

export { hasOpenModal, hasOpenLayer } from '../atoms/layers.ts';

const manager = createToastManager();
let mounted = false;
export const toast = {
  show(message: ToastMessage) {
    if (!mounted) {
      mountOverlay(() => <Toast label={i18n.app.name} manager={manager} />);
      mounted = true;
    }
    return manager.show(message);
  },
  update: manager.update,
  dismiss: manager.dismiss,
};

export function showToast(title: string, type: ToastMessage['type'] = 'info') {
  toast.show({ title, type });
}

interface ConfirmOptions {
  content?: ReactNode;
  title: string; description?: string; action: string; tone: 'danger' | 'destructive' | 'primary';
  onConfirm(): void | Promise<void>; failure?: string; onCancel?: () => void;
}
export function openConfirmDialog(options: ConfirmOptions) {
  function close() { view.dispose(); }
  function Confirm() {
    const [busy, wait] = useState(false);
    const [error, fail] = useState(false);
    async function submit() {
      if (busy) return;
      wait(true);
      try { await options.onConfirm(); close(); }
      catch { wait(false); fail(true); }
    }
    return <Dialog open title={options.title} closeLabel={i18n.chat.cancel}
      danger={options.tone !== 'primary'} description={options.description ?? ''}
      onOpenChange={open => { if (!open && !busy) { close(); options.onCancel?.(); } }}
      confirm={{ label: options.action, loading: busy, onConfirm: submit }}>
      {options.content}
      {error && <Status tone="error">{options.failure ?? i18n.settings.saveFailed}</Status>}
    </Dialog>;
  }
  const view = mountOverlay(() => <Confirm />);
}
