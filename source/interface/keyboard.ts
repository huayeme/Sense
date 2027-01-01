// A layout breakpoint says nothing about the keyboard. Preserve native editing
// for IME events, visible software keyboards and unidentified Enter events.
export function isPhysicalEnter(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return false;
  const { virtualKeyboard } = navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRectReadOnly } };
  return !virtualKeyboard?.boundingRect.height;
}
