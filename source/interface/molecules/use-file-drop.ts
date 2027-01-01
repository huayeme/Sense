import { useLayoutEffect, useRef } from 'react';

// A wider drop target includes the local control; listen on only one of them.
export function useFileDrop(onFiles?: (files: File[]) => void, target?: HTMLElement) {
  const local = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = target ?? local.current;
    if (!area) return;
    function drag(event: DragEvent) {
      const data = event.dataTransfer;
      if (event.defaultPrevented || !data?.types.includes('Files')) return;
      event.preventDefault();
      data.dropEffect = onFiles ? 'copy' : 'none';
      if (!onFiles || event.type !== 'drop') return;
      const files = Array.from(data.items)
        .filter(item => item.kind === 'file' && !item.webkitGetAsEntry?.()?.isDirectory)
        .map(item => item.getAsFile()).filter(file => file !== null);
      if (files.length) onFiles(files);
    }
    area.addEventListener('dragover', drag);
    area.addEventListener('drop', drag);
    return () => {
      area.removeEventListener('dragover', drag);
      area.removeEventListener('drop', drag);
    };
  }, [target, onFiles]);
  return local;
}
