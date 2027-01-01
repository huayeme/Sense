export function syncOverflowTitle(el: HTMLElement, text?: string) {
  if (el.scrollWidth > el.clientWidth) el.title = text ?? el.textContent ?? '';
  else el.removeAttribute('title');
}
