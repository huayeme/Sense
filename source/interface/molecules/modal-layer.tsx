import { Dialog } from '@base-ui/react/dialog';
import { useRef, type KeyboardEventHandler, type ReactNode, type RefObject } from 'react';
import { Backdrop, Surface } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';

export interface ModalLayerProps {
  title: string;
  variant: 'workspace' | 'panel' | 'search';
  popupRef?: RefObject<HTMLDivElement | null>;
  initialFocus?: RefObject<HTMLElement | null>;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  onClose(): void;
  onEscape?(): void;
  children: ReactNode;
}

// The owner unmounts the layer after any pending navigation or discard checks.
export function ModalLayer({ title, variant, popupRef, initialFocus, onKeyDown, onClose, onEscape, children }: ModalLayerProps) {
  const container = usePortalContainer();
  const local = useRef<HTMLDivElement>(null);
  const popup = popupRef ?? local;
  return (
    <Dialog.Root open onOpenChange={(open, details) => {
      if (open) return;
      details.cancel();
      if (details.reason === 'escape-key' && onEscape) onEscape();
      else onClose();
    }}>
      {/* The initial content host must exist during the first synchronous mount. */}
      <Dialog.Portal container={container}>
        <Dialog.Backdrop render={<Backdrop />} forceRender />
        <Dialog.Popup ref={popup} aria-label={title} render={<Surface variant={variant} />}
          initialFocus={initialFocus ?? popup} onKeyDown={onKeyDown}>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
