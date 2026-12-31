import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { FloatingPositioner, Surface } from '../atoms/surface.tsx';
import { usePortalContainer } from '../atoms/theme.tsx';
import { triggerElement, type ButtonTrigger } from '../atoms/button.tsx';

export interface TooltipProps {
  content: string;
  children: ButtonTrigger;
}

export function Tooltip({ content, children }: TooltipProps) {
  const container = usePortalContainer();
  return (
    <BaseTooltip.Root disabled={!content.trim()}>
      <BaseTooltip.Trigger render={triggerElement(children, 'tooltip')} />
      <BaseTooltip.Portal container={container}>
        <BaseTooltip.Positioner render={<FloatingPositioner hint />}>
          <BaseTooltip.Popup render={<Surface variant="tooltip" />}>{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
