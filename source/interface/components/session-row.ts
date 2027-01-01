import { typeClass, typeElement } from '../atoms/typography.ts';
import { i18n } from '../i18n/index.ts';
import { el } from './index.ts';

export function setSessionTitle(node: HTMLElement, text = '') {
  node.title = text;
  const base = text.replace(i18n.chat.branchSuffix, '');
  if (base === text) {
    node.textContent = text;
    return;
  }
  const line = el('span', `ui-session-branch ${typeClass('numeric')}`);
  line.append(el('span', '', base), text.slice(base.length));
  node.replaceChildren(line);
}

export function createSessionRow({ mode, onOpen }: { mode: 'select' | 'open'; onOpen?: () => void }) {
  const root = el(mode === 'select' ? 'label' : 'button', 'ui-session-row ui-option ui-action-row');
  if (root instanceof HTMLButtonElement) root.type = 'button';
  const main = el('span', 'ui-session-main');
  const title = typeElement('span', 'body', 'ui-session-title');
  const time = typeElement('span', 'caption', 'ui-session-time');
  main.append(title, time);
  root.append(main);
  root.onclick = onOpen ?? null;

  function sync({ name, meta, active }: { name?: string; meta: string; active: boolean }) {
    if (mode === 'open') {
      root.classList.toggle('active', active);
      root.setAttribute('aria-current', String(active));
      root.ariaLabel = name ?? null;
    }
    setSessionTitle(title, name);
    time.textContent = meta;
  }
  return { root, sync, select: (value: boolean) => root.classList.toggle('active', value) };
}
