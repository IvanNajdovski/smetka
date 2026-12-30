'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';

import { WindowVirtualList } from '@/components/lists/window-virtual-list/window-virtual-list.component';
import { ProductCategoryRow } from '@/components/lists/product-category-row/product-category-row.component';

import { CATEGORY_ROW_ESTIMATE_PX } from './product-category-rows.constants';
import type { IProductCategoryRowsProps } from './product-category-rows.types';

// the "By category" view (/products, My products, the brand page): a row per
// category, each with its most widely sold products and "View all".
// Virtualized (window-virtual-list): only the rows near the screen are in
// the DOM, so 20 rows of cards switch in and scroll without lag
export const ProductCategoryRows = ({ rows, isLoading, isError = false, withChips = true, isStale = false, emptyText, hrefOf, onViewAll, followed = false, brandId, q }: IProductCategoryRowsProps) => {
  const t = useTranslations('Compare');
  // each row's picked subcategory chip, kept here so a row scrolled out of
  // the virtual window and back keeps its pick
  const [picked, setPicked] = useState<Record<string, string | undefined>>({});
  if (isLoading) {
    return <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Rows} withChips={withChips} />;
  }
  if (isError && !rows.length) return <p className="text-slate">{t('error')}</p>;
  if (!rows.length) return <p className="text-slate">{emptyText}</p>;
  return (
    <WindowVirtualList
      items={rows}
      getKey={(row) => row.category.id}
      estimateSize={CATEGORY_ROW_ESTIMATE_PX}
      itemClassName="pb-12"
      className={isStale ? 'opacity-60' : ''}
      renderItem={(row) => (
        <ProductCategoryRow
          row={row}
          hrefOf={hrefOf}
          onViewAll={onViewAll}
          subcategoryId={picked[row.category.id]}
          onSubcategoryChange={(id) => setPicked((prev) => ({ ...prev, [row.category.id]: id }))}
          followed={followed}
          brandId={brandId}
          q={q}
        />
      )}
    />
  );
};
