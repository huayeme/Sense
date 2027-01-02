import { Toast as BaseToast } from '@base-ui/react/toast';
import { useLayoutEffect } from 'react';
import { LayerViewport, NoticeIcon, Surface, SurfaceBody, SurfaceDescription, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';
import { Icon } from '../atoms/icon.tsx';
import { Spinner } from '../atoms/spinner.tsx';

const icons = { info: 'info', success: 'checkCircle', warning: 'alert', error: 'alertCircle' } as const;
const duration = 3000;
const temporaryLimit = 3;
type Appearance = { type: keyof typeof icons | 'loading' };

export interface ToastMessage {
  id?: string;
  title: string;
  description?: string;
  type?: Appearance['type'];
  persistent?: boolean;
}

// Base UI reserves type="loading" for untimed promises. Keep appearance independent of lifetime.
function appearance(type: Appearance['type']) {
  return { data: { type }, priority: type === 'error' ? 'high' : 'low' } as const;
}

export function createToastManager() {
  const events = BaseToast.createToastManager<Appearance>();
  return {
    events,
    show({ id, title, description, type = 'info', persistent }: ToastMessage) {
      if (!title.trim()) return;
      return events.add({ id, title, description, ...appearance(type), timeout: persistent ? 0 : duration });
    },
    update(id: string, { type, persistent, ...content }: Partial<Omit<ToastMessage, 'id'>>) {
      events.update(id, {
        ...content,
        ...(type && appearance(type)),
        ...(persistent !== undefined && { timeout: persistent ? 0 : duration }),
      });
    },
    dismiss(id: string) { events.close(id); },
  };
}

export interface ToastProps {
  label: string;
  manager: ReturnType<typeof createToastManager>;
}

export function Toast({ label, manager }: ToastProps) {
  return <BaseToast.Provider toastManager={manager.events} limit={Infinity}>
    <ToastViewport label={label} />
  </BaseToast.Provider>;
}

function ToastViewport({ label }: Pick<ToastProps, 'label'>) {
  const container = usePortalContainer();
  const { toasts, close } = BaseToast.useToastManager<Appearance>();
  useLayoutEffect(() => {
    const temporary = toasts.filter(toast => toast.timeout !== 0 && toast.transitionStatus !== 'ending');
    if (!temporary.length) return;
    for (const toast of temporary.slice(temporaryLimit)) close(toast.id);
    // Capture before the target can create a new toast. Scrolling does not produce a click.
    function dismiss() { for (const toast of temporary) close(toast.id); }
    document.addEventListener('click', dismiss, true);
    return () => document.removeEventListener('click', dismiss, true);
  }, [toasts, close]);

  return (
    <BaseToast.Portal container={container}>
      <BaseToast.Viewport render={<LayerViewport notice />} aria-label={label}>
        {toasts.map(toast => {
          const type = toast.data?.type ?? 'info';
          return <BaseToast.Root render={<Surface variant="notice" />} key={toast.id} toast={toast} swipeDirection={[]}
            role="group" aria-modal={undefined} tabIndex={undefined} data-type={type}>
            <NoticeIcon>{type === 'loading' ? <Spinner size="sm" decorative /> : <Icon name={icons[type]} tone="inherit" />}</NoticeIcon>
            <BaseToast.Content render={<SurfaceBody variant="compact" />}>
              <BaseToast.Title render={<SurfaceTitle variant="label" />} />
              <BaseToast.Description render={<SurfaceDescription variant="detail" />} />
            </BaseToast.Content>
          </BaseToast.Root>;
        })}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}
