import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { usePortalContainer } from '../styles/theme.tsx';
import { tooltipParts } from './styles/tooltip.ts';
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
        <BaseTooltip.Positioner {...tooltipParts.positioner}>
          <BaseTooltip.Popup {...tooltipParts.popup}>{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
