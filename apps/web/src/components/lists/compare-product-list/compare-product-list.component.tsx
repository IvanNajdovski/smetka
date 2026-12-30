'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';

import { DebouncedSearchInput } from '@/components/inputs/debounced-search-input/debounced-search-input.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';

import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from './compare-product-list.constants';
import type { ICompareProductListProps } from './compare-product-list.types';

// every comparable product as deals-style cards (one row per chain, cheapest
// first), a page at a time with "Load more", and a name search (either
// script); the API sorts (promotions first). A page can add a toolbar
// beside the search, filters under it, and rows that stand in for the grid
// ("By category"; it hears the search through onSearchChange)
export const CompareProductList = ({
  departmentId,
  chain,
  brandId,
  companyId,
  categoryId,
  collection,
  followed,
  emptyText,
  label,
  cardFooter,
  toolbar,
  filters,
  rowsView,
  onSearchChange,
  showRows = false,
  pendingSkeleton,
}: ICompareProductListProps) => {
  const t = useTranslations('Compare');
  const [debounced, setDebounced] = useState('');
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const gridOn = !rowsView || !showRows;
  const { data, isLoading, isError, isPlaceholderData, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError, refetch } =
    useLandingProductsInfiniteQuery({ departmentId, chain, brandId, companyId, categoryId, collection, q, followed, enabled: gridOn });

  const products = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total ?? 0;
  useTrackSearch(q, followed ? 'my-products' : chain ? 'chain' : brandId ? 'brand' : companyId ? 'company' : collection ? 'collection' : 'list', data?.pages[0]?.total, !isFetching && !isPlaceholderData);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <DebouncedSearchInput
          onSearch={(value) => {
            setDebounced(value);
            onSearchChange?.(value.length >= MIN_SEARCH_LENGTH ? value : undefined);
          }}
          delayMs={SEARCH_DEBOUNCE_MS}
          label={t('searchLabel', { label })}
          placeholder={t('searchPlaceholder')}
          className="min-w-0 max-w-md flex-1"
        />
        {toolbar}
      </div>
      {filters ? <div className="-mt-3 mb-6 flex flex-col gap-2">{filters}</div> : null}
      {pendingSkeleton ? (
        pendingSkeleton
      ) : gridOn ? (
        <ProductGrid
            products={products}
            label={label}
            isLoading={isLoading}
            isError={isError}
            isLoadMoreError={isFetchNextPageError}
            onRetry={() => void refetch()}
            isStale={isPlaceholderData}
            total={total}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onLoadMore={() => fetchNextPage()}
            emptyText={q ? t('noMatch', { q }) : (emptyText ?? t('empty'))}
            currentCategoryId={categoryId}
            cardFooter={cardFooter}
          />
      ) : (
        rowsView
      )}
    </>
  );
};
