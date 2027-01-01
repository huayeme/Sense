import { useLayoutEffect, useState, type ReactNode } from 'react';
import { Dialog, Status, Toast, useToast, type ToastMessage } from '../ui.ts';
import { mountOverlay } from './screen.tsx';
import { i18n } from '../i18n/index.ts';

export function hasOpenModal() {
  return !!document.querySelector('dialog[open], [role=dialog], [role=alertdialog]');
}
export function hasOpenLayer() {
  return hasOpenModal() || !!document.querySelector('[role=menu], [role=listbox]');
}

let notify: ReturnType<typeof useToast>;
function Receiver() {
  const send = useToast();
  useLayoutEffect(() => { notify = send; }, [send]);
  return null;
}
export function showToast(title: string, type: ToastMessage['type'] = 'info') {
  if (!notify) {
    mountOverlay(() => <Toast label={i18n.app.name} closeLabel={i18n.chat.close}><Receiver /></Toast>);
  }
  notify({ title, type });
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
