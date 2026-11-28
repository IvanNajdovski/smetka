'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useBrandDirectoryInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';

import { Skeleton } from '@smetka/ui';
import { BrandDirectoryCard } from '@/components/cards/brand-directory-card/brand-directory-card.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import type { IBrandDirectoryPageProps } from './brand-directory-page.types';

// /brands: every brand with a product on the site as logo tiles, most
// products first, "Load more" for the next page; department chips keep the
// brands with products there (their cards then show those); the search finds a brand
// by any of its names, aliases or translations, in either script (the API)
export const BrandDirectoryPage = ({ initialPage }: IBrandDirectoryPageProps) => {
  const t = useTranslations('BrandDirectory');
  const tc = useTranslations('Common');
  const localName = useLocalName();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isFetching, isPlaceholderData, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useBrandDirectoryInfiniteQuery(q, departmentId, initialPage);

  const brands = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total;
  // the chips come with every page; the server-rendered first page has them before any fetch
  const departmentOptions = useMemo(
    () =>
      (data?.pages[0]?.departments ?? initialPage?.departments ?? []).map((d) => ({
        id: d.id,
        label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }),
        count: d.brandCount,
      })),
    [data, initialPage, localName],
  );

  useTrackSearch(q, 'brands', total, !isFetching && !isPlaceholderData);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-slate">{t('subtitle')}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput value={search} onChange={setSearch} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="w-full max-w-md" />
        {total !== undefined ? (
          <p aria-live="polite" className="text-sm text-slate">
            {q ? t('found', { count: total }) : t('count', { count: total })}
          </p>
        ) : null}
      </div>

      {departmentOptions.length ? (
        <FilterChipRow
          label={t('departmentsLabel')}
          allLabel={t('all')}
          options={departmentOptions}
          value={departmentId}
          onChange={setDepartmentId}
          className="mt-4"
        />
      ) : null}

      {isLoading ? (
        <div aria-busy="true" className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-64 rounded-card" />
          ))}
        </div>
      ) : isError && !brands.length ? (
        <p className="mt-6 text-slate">{t('unavailable')}</p>
      ) : brands.length ? (
        <>
          <ul className={`mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 ${isPlaceholderData ? 'opacity-60' : ''}`}>
            {brands.map((b) => (
              <li key={b.id} className="min-w-0">
                <BrandDirectoryCard brand={b} />
              </li>
            ))}
          </ul>
          {hasNextPage ? (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
              >
                {isFetchingNextPage ? tc('loading') : tc('loadMore')}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-6 text-slate">{q ? t('noMatch', { q }) : t('empty')}</p>
      )}
    </section>
  );
};
