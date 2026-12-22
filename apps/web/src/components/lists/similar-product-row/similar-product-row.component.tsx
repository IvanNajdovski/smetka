'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';
import type { TSimilarBy } from '@smetka/shared-types';

import { useSimilarOptionsQuery, useSimilarProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { PRODUCT_LABEL_ENABLED } from '@/utils/constants/features.constants';

import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import { SIMILAR_CHIPS } from './similar-product-row.constants';
import type { ISimilarProductRowProps } from './similar-product-row.types';

// the product page's "Similar products": the other products in its
// subcategory, every chain's price on each card, with "Similar by" chips
// (cheaper per kg/l/piece, on promotion, other brands; healthier, less
// processed and less sugar while the label data is on) that show only when
// they find something; the next page loads at the end of the row, and
// nothing shows when the product is alone in its subcategory
export const SimilarProductRow = ({ goldProductId, categoryId, categoryName }: ISimilarProductRowProps) => {
  const t = useTranslations('ProductPage');
  const [by, setBy] = useState<TSimilarBy>('all');
  const options = useSimilarOptionsQuery(goldProductId);
  const { data, isPending, isError, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useSimilarProductsInfiniteQuery(goldProductId, by);
  const products = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const counts = options.data?.counts;
  const chips = SIMILAR_CHIPS.filter((c) => (PRODUCT_LABEL_ENABLED || !c.label) && (counts?.[c.by] ?? 0) >= c.min);

  if (isError || (by === 'all' && !isPending && !products.length)) return null;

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
      {chips.length ? (
        <FilterChipRow
          options={chips.map((c) => ({ id: c.by, label: t(`similarBy.${c.by}`), count: counts?.[c.by] }))}
          value={by === 'all' ? undefined : by}
          onChange={(id) => setBy((id as TSimilarBy | undefined) ?? 'all')}
          allLabel={t('similarBy.all')}
          label={t('similarByLabel')}
        />
      ) : null}
      {isPending ? (
        <div aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className={`h-96 rounded-card ${i >= 2 ? 'hidden sm:block' : ''}`} />
          ))}
        </div>
      ) : (
        <div aria-busy={isPlaceholderData} className={`transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}>
          <HighlightProductList products={products} showOffers currentCategoryId={categoryId} onEndReached={loadMore} />
        </div>
      )}
    </section>
  );
};
