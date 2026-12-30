import { skeletonAttributes, type SkeletonVariant } from '../styles/loading.ts';

export type { SkeletonVariant };

export interface SkeletonProps {
  variant?: SkeletonVariant;
}

export function Skeleton({ variant = 'text' }: SkeletonProps) {
  return <span {...skeletonAttributes(variant)} aria-hidden="true" />;
}
