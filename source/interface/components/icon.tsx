import { ICONS, type IconName } from '../icons/index.ts';
import { iconAttributes, type IconSize, type IconTone } from '../styles/icon.ts';

export type { IconName, IconSize, IconTone };

export interface IconProps {
  name: IconName;
  size?: IconSize;
  tone?: IconTone;
}

export function Icon({ name, size = 'md', tone = 'default' }: IconProps) {
  if (!Object.hasOwn(ICONS, name)) throw new TypeError(`Unknown icon: ${name}`);
  return (
    <svg {...iconAttributes(size, tone)} viewBox="0 0 20 20" aria-hidden="true" focusable="false"
      dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
  );
}
