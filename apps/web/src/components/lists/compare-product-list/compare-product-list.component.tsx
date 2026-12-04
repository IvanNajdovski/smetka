'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';

import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';

import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from './compare-product-list.constants';
import type { ICompareProductListProps } from './compare-product-list.types';

// every comparable product as deals-style cards (one row per chain, cheapest
// first), a page at a time with "Load more", and a name search (either
// script); the API sorts (promotions first)
export const CompareProductList = ({
  departmentId,
  chain,
  brandId,
  companyId,
  categoryId,
  followed,
  emptyText,
  label,
  cardFooter,
}: ICompareProductListProps) => {
  const t = useTranslations('Compare');
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isPlaceholderData, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useLandingProductsInfiniteQuery({ departmentId, chain, brandId, companyId, categoryId, q, followed });

  const products = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total ?? 0;
  useTrackSearch(q, followed ? 'my-products' : chain ? 'chain' : brandId ? 'brand' : companyId ? 'company' : 'list', data?.pages[0]?.total, !isFetching && !isPlaceholderData);

  return (
    <>
      <SearchInput
        value={search}
        onChange={setSearch}
        label={t('searchLabel', { label })}
        placeholder={t('searchPlaceholder')}
        className="mb-6 max-w-md"
      />
      <ProductGrid
        products={products}
        label={label}
        isLoading={isLoading}
        isError={isError}
        isStale={isPlaceholderData}
        total={total}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        onLoadMore={() => fetchNextPage()}
        emptyText={q ? t('noMatch', { q }) : (emptyText ?? t('empty'))}
        cardFooter={cardFooter}
      />
    </>
  );
};
