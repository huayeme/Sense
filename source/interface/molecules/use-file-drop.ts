import { useLayoutEffect, useRef } from 'react';
import { hasOpenLayer } from '../atoms/layers.ts';

// A wider drop target includes the local control; listen on only one of them.
export function useFileDrop(onFiles?: (files: File[]) => void, target?: HTMLElement) {
  const local = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = target ?? local.current;
    if (!area) return;
    // A site-wide drop zone must also cancel the browser's default file open
    // over a modal, without forwarding that drop to the background composer.
    const listener = target?.ownerDocument.body ?? area;
    function drag(event: DragEvent) {
      const data = event.dataTransfer;
      if (event.defaultPrevented || !data?.types.includes('Files')) return;
      const blocked = target && hasOpenLayer();
      if (target && !blocked && !event.composedPath().includes(target)) return;
      event.preventDefault();
      data.dropEffect = onFiles && !blocked ? 'copy' : 'none';
      if (!onFiles || blocked || event.type !== 'drop') return;
      const files = Array.from(data.items)
        .filter(item => item.kind === 'file' && !item.webkitGetAsEntry?.()?.isDirectory)
        .map(item => item.getAsFile()).filter(file => file !== null);
      if (files.length) onFiles(files);
    }
    listener.addEventListener('dragover', drag);
    listener.addEventListener('drop', drag);
    return () => {
      listener.removeEventListener('dragover', drag);
      listener.removeEventListener('drop', drag);
    };
  }, [target, onFiles]);
  return local;
}
