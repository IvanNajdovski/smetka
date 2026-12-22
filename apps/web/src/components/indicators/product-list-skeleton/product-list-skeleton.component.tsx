import { Skeleton } from '@smetka/ui';

import { ProductListSkeletonVariantEnum, SKELETON_CHIP_WIDTHS } from './product-list-skeleton.constants';
import type { IProductListSkeletonProps } from './product-list-skeleton.types';

// placeholder cards while a product list loads or its view switches (By
// category | All), shaped like what's coming so the page doesn't jump
const RowCards = () => (
  <div className="flex gap-3 overflow-hidden pt-2 sm:gap-5">
    {Array.from({ length: 4 }, (_, i) => (
      <Skeleton key={i} className="h-[30rem] w-60 shrink-0 rounded-card sm:w-auto sm:flex-1" />
    ))}
  </div>
);

export const ProductListSkeleton = ({ variant, withChips = true }: IProductListSkeletonProps) => {
  if (variant === ProductListSkeletonVariantEnum.Row) {
    return (
      <div aria-busy="true">
        <RowCards />
      </div>
    );
  }
  if (variant === ProductListSkeletonVariantEnum.Rows) {
    // the same spacing as product-category-row: heading + "View all" (mb-3),
    // the chip row (chips text-sm py-1, mb-3), the cards; rows pb-12 apart
    return (
      <div aria-busy="true" className="flex flex-col gap-12">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <Skeleton className="h-7 w-56 rounded-control" />
              <Skeleton className="h-5 w-20 rounded-control" />
            </div>
            {withChips ? (
              <div className="mb-3 flex gap-2 overflow-hidden py-0.5">
                {SKELETON_CHIP_WIDTHS.map((w, j) => (
                  <Skeleton key={j} className={`h-[30px] shrink-0 rounded-chip ${w}`} />
                ))}
              </div>
            ) : null}
            <RowCards />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-busy="true" className="grid grid-cols-1 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-44 rounded-card sm:h-96" />
      ))}
    </div>
  );
};
