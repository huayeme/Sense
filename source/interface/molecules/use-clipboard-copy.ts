import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type CopyState = 'idle' | 'copying' | 'copied' | 'failed';

export interface CopyLabels {
  copyLabel: string;
  copiedLabel: string;
  failedLabel: string;
}

export function useClipboardCopy(text: string, { copyLabel, copiedLabel, failedLabel }: CopyLabels, onError?: () => void) {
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
    if (!text || activeCopy.current) return;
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
    } finally {
      if (activeCopy.current === operation) activeCopy.current = null;
    }
  }

  const icon = state === 'copied' ? 'check' : state === 'failed' ? 'alertCircle' : 'copy';
  const label = state === 'copied' ? copiedLabel : state === 'failed' ? failedLabel : copyLabel;
  return { icon, label, copy, loading: state === 'copying' } as const;
}
