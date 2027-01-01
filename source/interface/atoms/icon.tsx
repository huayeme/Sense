import { iconShape, type IconProps } from './icon-shape.ts';
import './icons.css';

export type { IconName } from '../icons/index.ts';
export type { IconProps, IconSize, IconTone } from './icon-shape.ts';

export function Icon(props: IconProps) {
  const { attributes, className, paths } = iconShape(props);
  return <svg {...attributes} className={className} dangerouslySetInnerHTML={{ __html: paths }} />;
}
