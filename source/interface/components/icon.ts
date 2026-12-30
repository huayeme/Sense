import { ICONS, type IconName } from '../icons/index.ts';
import { applyIconStyle, type IconSize, type IconTone } from '../styles/icon.ts';

export type { IconName, IconSize, IconTone };

type IconOptions = { size?: IconSize; tone?: IconTone };

export function Icon(name: IconName, { size = 'md', tone = 'default' }: IconOptions = {}) {
  if (!Object.hasOwn(ICONS, name)) throw new TypeError(`Unknown icon: ${name}`);
  const host = document.createElement('span');
  host.setAttribute('aria-hidden', 'true');
  const root = host.attachShadow({ mode: 'closed' });
  const graphic = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  graphic.setAttribute('viewBox', '0 0 20 20');
  graphic.innerHTML = ICONS[name];
  applyIconStyle(root, graphic, size, tone);
  root.append(graphic);
  return host;
}
