import { Toast as BaseToast } from '@base-ui/react/toast';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePortalContainer } from '../styles/theme.tsx';
import { toastParts } from './styles/toast.ts';
import { Button, triggerElement } from '../atoms/button.tsx';
import { Icon } from '../atoms/icon.tsx';

export interface ToastMessage {
  title: string;
  description?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
}

export interface ToastProps {
  label: string;
  closeLabel: string;
  children: ReactNode;
}

const icons = { info: 'info', success: 'checkCircle', warning: 'alert', error: 'alertCircle' } as const;
const Notify = createContext<((message: ToastMessage) => void) | null>(null);

export function useToast() {
  const notify = useContext(Notify);
  if (!notify) throw new Error('Missing Toast provider');
  return notify;
}

export function Toast({ label, closeLabel, children }: ToastProps) {
  const [queue, setQueue] = useState<ToastMessage[]>([]);
  const notify = useCallback(({ title, description, type = 'info' }: ToastMessage) => {
    if (title.trim()) setQueue(current => [...current, { title, description, type }]);
  }, []);
  const advance = useCallback(() => setQueue(current => current.slice(1)), []);

  return (
    <Notify value={notify}>
      {children}
      <BaseToast.Provider>
        <ToastViewport label={label} closeLabel={closeLabel} message={queue[0]} onRemove={advance} />
      </BaseToast.Provider>
    </Notify>
  );
}

type ViewportProps = Pick<ToastProps, 'label' | 'closeLabel'> & {
  message?: ToastMessage;
  onRemove: () => void;
};

function ToastViewport({ label, closeLabel, message, onRemove }: ViewportProps) {
  const container = usePortalContainer();
  const { add, toasts } = BaseToast.useToastManager();
  const active = useRef<ToastMessage | undefined>(undefined);
  useEffect(() => {
    if (!message || message === active.current) return;
    active.current = message;
    add({ ...message, priority: message.type === 'error' ? 'high' : 'low', onRemove });
  }, [message, add, onRemove]);

  return (
    <BaseToast.Portal container={container}>
      <BaseToast.Viewport {...toastParts.viewport} aria-label={label}>
        {toasts.map(toast => (
          <BaseToast.Root {...toastParts.root} key={toast.id} toast={toast} swipeDirection={[]}>
            <span {...toastParts.icon}><Icon name={icons[message?.type ?? 'info']} tone="inherit" /></span>
            <BaseToast.Content {...toastParts.content}>
              <BaseToast.Title {...toastParts.title} />
              <BaseToast.Description {...toastParts.description} />
            </BaseToast.Content>
            <BaseToast.Close render={triggerElement(<Button icon="close" variant="ghost" aria-label={closeLabel} />)} />
          </BaseToast.Root>
        ))}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}
