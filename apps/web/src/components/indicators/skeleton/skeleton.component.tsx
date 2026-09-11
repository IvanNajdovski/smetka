import type { ISkeletonProps } from './skeleton.types';

export const Skeleton = ({ className = '' }: ISkeletonProps) => {
  return <div aria-hidden className={`animate-pulse rounded-md bg-ink-2/10 ${className}`} />;
};
