import { typeClass } from '../atoms/typography.ts';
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
