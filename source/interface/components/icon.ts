import { ICONS, type IconName } from '../icons/index.ts';
import { applyIconStyle, type IconSize, type IconTone } from '../styles/icon.ts';

export type { IconName, IconSize, IconTone };

type IconOptions = { size?: IconSize; tone?: IconTone };

export function Icon(name: IconName, { size = 'md', tone = 'default' }: IconOptions = {}) {
  if (!Object.hasOwn(ICONS, name)) throw new TypeError(`Unknown icon: ${name}`);
  const host = document.createElement('span');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = ICONS[name];
  applyIconStyle(root, size, tone);
  return host;
}
