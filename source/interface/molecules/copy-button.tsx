import { Button } from '../atoms/button.tsx';
import { useClipboardCopy, type CopyLabels } from './use-clipboard-copy.ts';

export interface CopyButtonProps extends CopyLabels {
  text: string;
  showLabel?: boolean;
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  onError?: () => void;
}

export function CopyButton({ text, showLabel, size, disabled, onError, ...labels }: CopyButtonProps) {
  const { icon, label, copy, loading } = useClipboardCopy(text, labels, onError);
  const props = { size, disabled: disabled || !text, loading, onClick: copy };
  return showLabel
    ? <Button {...props} icon={icon}>{label}</Button>
    : <Button {...props} variant="ghost" icon={icon} aria-label={label} />;
}
