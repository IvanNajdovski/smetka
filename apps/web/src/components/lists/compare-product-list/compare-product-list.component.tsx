'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

import { ProductCard } from '@/components/cards/product-card/product-card.component';
import { Skeleton } from '@smetka/ui';

import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from './compare-product-list.constants';
import type { ICompareProductListProps } from './compare-product-list.types';

// every comparable product as deals-style cards (one row per chain, cheapest
// first), a page at a time with "Load more", and a name search (either
// script); the API sorts (promotions first). While searching, the excluded
// products (the deals above) show too, so a search finds everything.
export const CompareProductList = ({
  departmentId,
  chain,
  brandId,
  categoryId,
  excludeIds,
  followed,
  emptyText,
  label,
}: ICompareProductListProps) => {
  const t = useTranslations('Compare');
  const tc = useTranslations('Common');
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isPlaceholderData, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useLandingProductsInfiniteQuery({ departmentId, chain, brandId, categoryId, q, followed });

  const exclude = q ? undefined : excludeIds;
  const products = useMemo(
    () => (data?.pages ?? []).flatMap((p) => p.items).filter((p) => !exclude?.has(p.goldProductId)),
    [data, exclude],
  );
  // the deals left out above are on this list too (the same products, priced the same way)
  const total = Math.max(products.length, (data?.pages[0]?.total ?? 0) - (exclude?.size ?? 0));

  const searchBox = (
    <div className="relative mb-6 max-w-md">
      <MagnifyingGlassIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate"
      />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label={t('searchLabel', { label })}
        placeholder={t('searchPlaceholder')}
        className="w-full rounded-control border border-line bg-surface py-2.5 pr-3.5 pl-9 text-sm text-foreground outline-none transition-colors placeholder:text-slate focus:border-teal focus:ring-2 focus:ring-teal/20"
      />
    </div>
  );

  if (isLoading) {
    return (
      <>
        {searchBox}
        <div aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-96 rounded-card" />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      {searchBox}
      {isError ? (
        <p className="text-slate">{t('error')}</p>
      ) : !products.length ? (
        <p className="text-slate">{q ? t('noMatch', { q }) : (emptyText ?? t('empty'))}</p>
      ) : (
        <>
          <ul
            aria-label={label}
            aria-busy={isPlaceholderData}
            className={`grid grid-cols-2 items-start gap-3 transition-opacity sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 ${isPlaceholderData ? 'opacity-60' : ''}`}
          >
            {products.map((product) => (
              <li key={product.goldProductId}>
                <ProductCard product={product} offers={product.offers} />
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-col items-center gap-3">
            <p className="text-xs text-slate" aria-live="polite">
              {tc('showing', { shown: products.length, total })}
            </p>
            {hasNextPage ? (
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
              >
                {isFetchingNextPage ? tc('loading') : tc('loadMore')}
              </button>
            ) : null}
          </div>
        </>
      )}
    </>
  );
};
