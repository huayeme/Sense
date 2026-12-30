import { Avatar as BaseAvatar } from '@base-ui/react/avatar';
import { avatarAttributes, avatarImage, type AvatarSize } from '../styles/avatar.ts';

export type { AvatarSize };

export interface AvatarProps {
  name: string;
  src?: string;
  size?: AvatarSize;
  decorative?: boolean;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function Avatar({ name, src, size = 'md', decorative = false }: AvatarProps) {
  const label = name.trim();
  const initial = graphemes.segment(label).containing(0)?.segment;
  if (!initial) throw new TypeError('Avatar requires a name');
  const image = src?.trim();

  return (
    <BaseAvatar.Root
      {...avatarAttributes(size)}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      {image && <BaseAvatar.Image {...avatarImage} src={image} alt="" referrerPolicy="no-referrer" />}
      <BaseAvatar.Fallback>{initial.toUpperCase()}</BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}
