import styles from './avatar.module.css';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

export function avatarAttributes(size: AvatarSize) {
  return { className: styles.avatar, 'data-size': size };
}

export const avatarImage = { className: styles.image };
