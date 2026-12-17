'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { formatCount } from '@/utils/helpers/price.helpers';
import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import type { IChainNewProductsProps } from './chain-new-products.types';

// "New at <chain>" (the home hero's chain slide and the chain page): the
// products the chain first listed in the last 30 days, newest first, laid
// out like a highlight row (the claim on the left, a carousel that loads
// the next page at its end); nothing shows while it has none
export const ChainNewProducts = ({ chainSlug, chainName, enabled = true, className = '' }: IChainNewProductsProps) => {
  const t = useTranslations('Highlight');
  const locale = useLocale();
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useLandingProductsInfiniteQuery({
    chain: chainSlug,
    fresh: true,
    enabled,
  });
  const products = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;
  if (!products.length) return null;

  return (
    <div className={`flex flex-col gap-4 md:flex-row md:items-start md:gap-6 ${className}`}>
      <div className="flex min-w-0 shrink-0 flex-col gap-1 md:w-56 md:pt-4">
        <div className="flex flex-col gap-1 border-l-2 border-amber pl-4">
          <p className="text-xs font-medium tracking-wide text-slate uppercase">{t('newAt', { chain: chainName })}</p>
          <p className="text-2xl font-semibold text-foreground">{t('newCount', { count: total, countText: formatCount(total, locale) })}</p>
          <p className="text-xs text-slate">{t('newDetail')}</p>
        </div>
      </div>
      <HighlightProductList
        products={products}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
      />
    </div>
  );
};
