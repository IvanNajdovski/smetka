'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import type { ISimilarProductRowProps } from './similar-product-row.types';

// the product page's "Similar products": the other products in its
// subcategory, every chain's price on each card, in the compare list's
// order (deals first, then the most widely sold); the next page loads at
// the end of the row; nothing shows when the product is alone in it
export const SimilarProductRow = ({ goldProductId, categoryId, categoryName }: ISimilarProductRowProps) => {
  const t = useTranslations('ProductPage');
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useLandingProductsInfiniteQuery({
    categoryId,
  });
  const products = useMemo(
    () => data?.pages.flatMap((p) => p.items).filter((p) => p.goldProductId !== goldProductId) ?? [],
    [data, goldProductId],
  );

  if (isError || (!isPending && !products.length)) return null;

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };

  return (
    <section aria-labelledby="similar-products" className="mt-10 flex min-w-0 flex-col gap-4">
      <div>
        <h2 id="similar-products" className="text-lg font-semibold tracking-tight">
          {t('similarTitle')}
        </h2>
        <p className="mt-1 text-sm text-slate">{t('similarSubtitle', { category: categoryName })}</p>
      </div>
      {isPending ? (
        <div aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className={`h-96 rounded-card ${i >= 2 ? 'hidden sm:block' : ''}`} />
          ))}
        </div>
      ) : (
        <HighlightProductList products={products} showOffers onEndReached={loadMore} />
      )}
    </section>
  );
};
