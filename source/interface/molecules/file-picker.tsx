import { useRef, type ReactNode } from 'react';
import { FileInput } from '../atoms/file-input.tsx';

export interface FilePickerProps {
  label: string;
  multiple?: boolean;
  onFiles(files: File[]): void;
  children(open: (accept?: string) => void): ReactNode;
}

export function FilePicker({ label, multiple, onFiles, children }: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  function open(accept = '') {
    const field = input.current;
    if (!field) return;
    field.accept = accept;
    field.click();
  }
  function select(files: File[]) {
    if (input.current) input.current.value = '';
    if (files.length) onFiles(files);
  }
  return <>
    {children(open)}
    <div hidden>
      <FileInput ref={input} aria-label={label} multiple={multiple} onValueChange={select} />
    </div>
  </>;
}
