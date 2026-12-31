import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { useRef, type ReactNode } from 'react';
import { dialogParts } from './styles/dialog.ts';
import { usePortalContainer } from '../styles/theme.tsx';
import { Button, triggerElement } from '../atoms/button.tsx';

type ConfirmAction = {
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  loading?: boolean;
};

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
        <BaseDialog.Backdrop {...dialogParts.backdrop} forceRender />
        <BaseDialog.Popup {...dialogParts.popup} initialFocus={danger ? cancel : undefined}>
          <BaseDialog.Title {...dialogParts.title}>{title}</BaseDialog.Title>
          <div {...dialogParts.body}>
            {description && <BaseDialog.Description {...dialogParts.description}>{description}</BaseDialog.Description>}
            {children}
          </div>
          <div {...dialogParts.actions}>
            <BaseDialog.Close
              ref={cancel}
              disabled={busy}
              render={triggerElement(<Button disabled={busy}>{closeLabel}</Button>)}
            />
            {confirm && (
              <Button
                variant={danger ? 'danger' : 'primary'}
                disabled={confirm.disabled}
                loading={busy}
                onClick={confirm.onConfirm}
              >
                {confirm.label}
              </Button>
            )}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </Root>
  );
}
