import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../atoms/button.tsx';

export type CopyState = 'idle' | 'copying' | 'copied' | 'failed';

export function useClipboardCopy(text: string, onError?: () => void) {
  const [state, setState] = useState<CopyState>('idle');
  const activeCopy = useRef<symbol | null>(null);

  useLayoutEffect(() => {
    setState('idle');
    return () => { activeCopy.current = null; };
  }, [text]);

  useEffect(() => {
    if (state !== 'copied' && state !== 'failed') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    if (!text) return;
    const operation = Symbol();
    activeCopy.current = operation;
    setState('copying');
    try {
      await navigator.clipboard.writeText(text);
      if (activeCopy.current === operation) setState('copied');
    } catch {
      if (activeCopy.current !== operation) return;
      setState('failed');
      onError?.();
    }
  }

  return { state, copy };
}

export interface CopyButtonProps {
  text: string;
  copyLabel: string;
  copiedLabel: string;
  failedLabel: string;
  showLabel?: boolean;
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  onError?: () => void;
}

export function CopyButton({
  text, copyLabel, copiedLabel, failedLabel, showLabel, size, disabled, onError,
}: CopyButtonProps) {
  const { state, copy } = useClipboardCopy(text, onError);
  const icon = state === 'copied' ? 'check' : state === 'failed' ? 'alertCircle' : 'copy';
  const label = state === 'copied' ? copiedLabel : state === 'failed' ? failedLabel : copyLabel;
  const props = { size, disabled: disabled || !text, loading: state === 'copying', onClick: copy };
  return showLabel
    ? <Button {...props} icon={icon}>{label}</Button>
    : <Button {...props} variant="ghost" icon={icon} aria-label={label} />;
}
