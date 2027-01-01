import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { useRef, type ReactNode } from 'react';
import { ActionRow, Backdrop, Surface, SurfaceBody, SurfaceDescription, SurfaceTitle } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';
import { Button, triggerElement } from '../atoms/button.tsx';

type ConfirmAction = {
  label: string;
  disabled?: boolean;
  loading?: boolean;
} & (
  | { onConfirm: () => void; form?: never }
  | { form: string; onConfirm?: never }
);

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  closeLabel: string;
  children?: ReactNode;
} & (
  | { danger: true; description: string; confirm: ConfirmAction }
  | { danger?: false; description?: string; confirm?: ConfirmAction }
);

export function Dialog({
  open, onOpenChange, title, closeLabel, description, children, confirm, danger = false,
}: DialogProps) {
  const container = usePortalContainer();
  const cancel = useRef<HTMLButtonElement>(null);
  const busy = confirm?.loading;
  const Root = danger ? AlertDialog.Root : BaseDialog.Root;

  function changeOpen(next: boolean, details: BaseDialog.Root.ChangeEventDetails) {
    if (busy && !next) details.cancel();
    else onOpenChange(next);
  }

  return (
    <Root open={open} onOpenChange={changeOpen}>
      <BaseDialog.Portal container={container}>
        <BaseDialog.Backdrop render={<Backdrop />} forceRender />
        <BaseDialog.Popup render={<Surface variant="dialog" />} initialFocus={danger ? cancel : undefined}>
          <BaseDialog.Title render={<SurfaceTitle variant="subtitle" />}>{title}</BaseDialog.Title>
          <SurfaceBody>
            {description && <BaseDialog.Description render={<SurfaceDescription />}>{description}</BaseDialog.Description>}
            {children}
          </SurfaceBody>
          <ActionRow>
            <BaseDialog.Close
              ref={cancel}
              disabled={busy}
              render={triggerElement(<Button disabled={busy}>{closeLabel}</Button>)}
            />
            {confirm && (
              <Button
                type={confirm.form ? 'submit' : 'button'}
                form={confirm.form}
                variant={danger ? 'danger' : 'primary'}
                disabled={confirm.disabled}
                loading={busy}
                onClick={confirm.onConfirm}
              >
                {confirm.label}
              </Button>
            )}
          </ActionRow>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </Root>
  );
}
