import styles from './loading.module.css';

export type SkeletonVariant = 'text' | 'control' | 'avatar' | 'icon';

export function skeletonAttributes(variant: SkeletonVariant) {
  return { className: styles.skeleton, 'data-variant': variant };
}
