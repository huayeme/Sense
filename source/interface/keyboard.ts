import type { EnterDevice } from './index.ts';

// Device preferences do not change when a window is resized or a keyboard is attached.
// iPadOS may identify itself as a Mac when requesting the desktop site.
export function messageDevice(): EnterDevice {
  const { userAgent, maxTouchPoints } = navigator;
  const handheld = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(userAgent)
    || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  return handheld ? 'handheld' : 'computer';
}

function plainEnter(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  return event.code === 'Enter' || event.code === 'NumpadEnter';
}

// Search navigation is independent of message preferences.
export function isPhysicalEnter(event: KeyboardEvent) {
  const { virtualKeyboard } = navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRectReadOnly } };
  return plainEnter(event) && !virtualKeyboard?.boundingRect.height;
}

export function bindSendOnEnter(input: HTMLTextAreaElement, send: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  const handheld = messageDevice() === 'handheld';
  let composing = false, keyDown = false;
  let confirmation: number | undefined;
  input.addEventListener('compositionstart', () => { composing = true; }, { signal });
  input.addEventListener('compositionend', () => {
    // Some IMEs finish composition just before dispatching the confirming Enter.
    composing = false;
    window.clearTimeout(confirmation);
    confirmation = window.setTimeout(() => { confirmation = undefined; }, 0);
  }, { signal });
  input.addEventListener('blur', () => { composing = keyDown = false; }, { signal });
  input.addEventListener('keyup', () => { keyDown = false; }, { signal });
  input.addEventListener('keydown', event => {
    keyDown = true;
    if (composing || confirmation !== undefined || !event.cancelable || !plainEnter(event)) return;
    event.preventDefault();
    if (!event.repeat) send();
  }, { signal });
  // Some mobile keyboards emit a native line break without a key event. Never
  // reinterpret a key we already handled or deliberately left to the editor.
  if (handheld) input.addEventListener('beforeinput', event => {
    if (event.inputType !== 'insertLineBreak' && event.inputType !== 'insertParagraph') return;
    if (keyDown || composing || confirmation !== undefined || event.isComposing || event.defaultPrevented || !event.cancelable) return;
    event.preventDefault();
    send();
  }, { signal });
  return () => { controller.abort(); window.clearTimeout(confirmation); };
}
