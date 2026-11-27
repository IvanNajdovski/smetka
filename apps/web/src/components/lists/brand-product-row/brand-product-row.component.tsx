'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';

import type { IBrandProductRowProps } from './brand-product-row.types';

// the home page's brand section, right side: one brand's products on a
// carousel (every chain's price on each card), a name search and the
// brand's categories as chips; the next page loads at the end of the row
export const BrandProductRow = ({ brandId, brandName, categories, preferDepartmentId, chain }: IBrandProductRowProps) => {
  const t = useTranslations('BrandSpotlight');
  const tb = useTranslations('BrandPage');
  const tc = useTranslations('Compare');
  const localName = useLocalName();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);

  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isPending, isError, isPlaceholderData, isFetching, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useLandingProductsInfiniteQuery({ brandId, categoryId, preferDepartmentId, chain, q });
  const products = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  useTrackSearch(q, 'brand', data?.pages[0]?.total, !isFetching && !isPlaceholderData);

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SearchInput
        value={search}
        onChange={setSearch}
        label={t('searchLabel', { brand: brandName })}
        placeholder={t('searchPlaceholder', { brand: brandName })}
        className="max-w-md"
      />
      {categories.length > 1 ? (
        <FilterChipRow
          options={categories.map((c) => ({ id: c.id, label: localName({ mk: c.name, en: c.nameEn, sq: c.nameSq }) }))}
          value={categoryId}
          onChange={setCategoryId}
          allLabel={tb('all')}
          label={tb('filterLabel')}
        />
      ) : null}
      {isPending ? (
        <div aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className={`h-96 rounded-card ${i === 2 ? 'hidden sm:block' : ''}`} />
          ))}
        </div>
      ) : isError ? (
        <p className="text-slate">{tc('error')}</p>
      ) : !products.length ? (
        <p className="text-slate">{q ? tc('noMatch', { q }) : tb('empty', { brand: brandName })}</p>
      ) : (
        <div aria-busy={isPlaceholderData} className={`transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}>
          <HighlightProductList products={products} showOffers onEndReached={loadMore} />
        </div>
      )}
    </div>
  );
};
