import { useEffect, useState } from 'react';
import { Button } from '../atoms/button.tsx';

export interface CopyButtonProps {
  text: string;
  copyLabel: string;
  copiedLabel: string;
  failedLabel: string;
  showLabel?: boolean;
  disabled?: boolean;
  onError?: () => void;
}

export function CopyButton({
  text, copyLabel, copiedLabel, failedLabel, showLabel, disabled, onError,
}: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    setState('idle');
  }, [text]);

  useEffect(() => {
    if (state !== 'copied' && state !== 'failed') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    setState('copying');
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
      onError?.();
    }
  }

  const icon = state === 'copied' ? 'check' : state === 'failed' ? 'alertCircle' : 'copy';
  const label = state === 'copied' ? copiedLabel : state === 'failed' ? failedLabel : copyLabel;
  const props = { disabled: disabled || !text, loading: state === 'copying', onClick: copy };
  return showLabel
    ? <Button {...props} icon={icon}>{label}</Button>
    : <Button {...props} variant="ghost" icon={icon} aria-label={label} />;
}
