import { useRef } from 'react';
import { Row, Stack } from '../atoms/layout.tsx';
import { ReadOnlyText } from '../atoms/read-only-text.tsx';
import { CopyButton, type CopyButtonProps } from './copy-button.tsx';

export type CopyableTextProps = Pick<CopyButtonProps, 'text' | 'copyLabel' | 'copiedLabel' | 'failedLabel'> & {
  label: string;
};

export function CopyableText({ label, ...copy }: CopyableTextProps) {
  const content = useRef<HTMLDivElement>(null);

  function selectText() {
    if (content.current) document.getSelection()?.selectAllChildren(content.current);
  }

  return (
    <Row>
      <Stack grow>
        <ReadOnlyText ref={content} label={label}>{copy.text}</ReadOnlyText>
      </Stack>
      <CopyButton {...copy} onError={selectText} />
    </Row>
  );
}
