import styles from './loading.module.css';

export type SpinnerSize = 'sm' | 'md' | 'lg';
export type SkeletonVariant = 'text' | 'control' | 'avatar' | 'icon';

export function spinnerAttributes(size: SpinnerSize) {
  return { className: styles.spinner, 'data-size': size };
}

export function skeletonAttributes(variant: SkeletonVariant) {
  return { className: styles.skeleton, 'data-variant': variant };
}
