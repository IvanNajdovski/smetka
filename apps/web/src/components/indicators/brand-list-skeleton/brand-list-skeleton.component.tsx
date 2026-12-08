import { Skeleton } from '@smetka/ui';

import { BrandListSkeletonVariantEnum } from './brand-list-skeleton.constants';
import type { IBrandListSkeletonProps } from './brand-list-skeleton.types';

// /brands while its list loads or a view switch renders: the size of the
// real cards (brand-directory-card) and rows (brand-category-rows), so
// nothing jumps when they arrive
export const BrandListSkeleton = ({ variant }: IBrandListSkeletonProps) => {
  if (variant === BrandListSkeletonVariantEnum.Rows) {
    return (
      <div aria-busy="true" className="flex flex-col gap-12">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <Skeleton className="h-7 w-56 rounded-control" />
              <Skeleton className="h-5 w-20 rounded-control" />
            </div>
            <div className="flex gap-4 overflow-hidden">
              {Array.from({ length: 4 }, (_, j) => (
                <Skeleton key={j} className="h-80 w-78 shrink-0 rounded-card sm:w-94" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-busy="true" className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-64 rounded-card" />
      ))}
    </div>
  );
};
