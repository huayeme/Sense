import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { Surface, useAnchoredPopup } from '../atoms/surface.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';

export interface TooltipProps {
  content: string;
  children: ButtonTrigger;
}

export function Tooltip({ content, children }: TooltipProps) {
  const { container, positioner } = useAnchoredPopup('hint');
  return (
    <BaseTooltip.Root disabled={!content.trim()}>
      <BaseTooltip.Trigger render={triggerElement(children, 'tooltip')} />
      <BaseTooltip.Portal container={container}>
        <BaseTooltip.Positioner {...positioner}>
          <BaseTooltip.Popup render={<Surface variant="tooltip" />}>{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
