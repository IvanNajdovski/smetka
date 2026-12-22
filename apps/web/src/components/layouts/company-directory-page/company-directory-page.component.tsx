'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { useCompanyDirectoryInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { countryName } from '@/utils/helpers/country.helpers';

import { Skeleton } from '@smetka/ui';
import { CompanyDirectoryCard } from '@/components/cards/company-directory-card/company-directory-card.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { UrlQuerySync } from '@/components/navigation/url-query-sync/url-query-sync.component';

import type { ICompanyDirectoryPageProps } from './company-directory-page.types';

// writes the address without a server round trip; an empty value drops its parameter
const urlWith = (params: Record<string, string | undefined>) => {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  return url;
};

// /companies: every maker and distributor with a page, most products first,
// "Load more" for the next page, a name search (either script), department
// chips (counts and brand tiles then cover that department) and country chips. A chip counts what
// picking it would list, and one that would list nothing is left out.
// The search and both picks live in the address (?q=, ?departmentId=,
// ?country=), so Back from a company, a refresh or a shared link keeps them.
export const CompanyDirectoryPage = ({ initialPage }: ICompanyDirectoryPageProps) => {
  const t = useTranslations('CompanyDirectory');
  const tc = useTranslations('Common');
  const locale = useLocale();
  const localName = useLocalName();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>();
  const [country, setCountry] = useState<string>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isPlaceholderData, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError, refetch } =
    useCompanyDirectoryInfiniteQuery(q, departmentId, country, initialPage);

  // the address leads: a chip pushes it (Back undoes a pick), the search box
  // only rewrites it, and a change from outside (Back) resets the box
  const urlQRef = useRef<string | undefined>(undefined);
  const onUrlQ = useCallback((value: string) => {
    if (value === urlQRef.current) return;
    urlQRef.current = value;
    setSearch(value);
  }, []);
  const onUrlDepartment = useCallback((value: string) => setDepartmentId(value || undefined), []);
  const onUrlCountry = useCallback((value: string) => setCountry(value || undefined), []);
  useEffect(() => {
    // not before the address was read, or it would be wiped
    if (urlQRef.current === undefined || urlQRef.current === debounced) return;
    urlQRef.current = debounced;
    // null, not history.state: Next ignores a write that carries its own state,
    // and Back would then leave the old search in the box
    window.history.replaceState(null, '', urlWith({ q: debounced }));
  }, [debounced]);
  const pickDepartment = (id: string | undefined) => {
    setDepartmentId(id);
    window.history.pushState(null, '', urlWith({ departmentId: id }));
  };
  const pickCountry = (id: string | undefined) => {
    setCountry(id);
    window.history.pushState(null, '', urlWith({ country: id }));
  };
  const clearFilters = () => {
    setSearch('');
    setDepartmentId(undefined);
    setCountry(undefined);
    window.history.pushState(null, '', urlWith({ q: undefined, departmentId: undefined, country: undefined }));
  };

  const companies = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total;
  const departmentOptions = useMemo(
    () =>
      (data?.pages[0]?.departments ?? []).map((d) => ({
        id: d.id,
        label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }),
        count: d.companyCount,
      })).filter((d) => d.count > 0 || d.id === departmentId),
    [data, localName, departmentId],
  );
  const countryOptions = useMemo(
    () => (data?.pages[0]?.countries ?? []).map((c) => ({ id: c.country, label: countryName(c.country, locale), count: c.companyCount })).filter((c) => c.count > 0 || c.id === country),
    [data, locale, country],
  );
  const filtered = Boolean(q || departmentId || country);
  const canClear = Boolean(search || departmentId || country);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <Suspense fallback={null}>
        <UrlQuerySync param="q" onChange={onUrlQ} />
        <UrlQuerySync param="departmentId" onChange={onUrlDepartment} />
        <UrlQuerySync param="country" onChange={onUrlCountry} />
      </Suspense>
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-slate">{t('subtitle')}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput value={search} onChange={setSearch} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="w-full max-w-md" />
        {total !== undefined ? (
          <p aria-live="polite" className="text-sm text-slate">
            {/* the old filter's count would read as the new one's */}
            {isPlaceholderData ? tc('loading') : filtered ? t('found', { count: total }) : t('count', { count: total })}
          </p>
        ) : null}
        {canClear ? (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-sm text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('clearFilters')}
          </button>
        ) : null}
      </div>

      {departmentOptions.length ? (
        <FilterChipRow
          label={t('departmentsLabel')}
          allLabel={t('allDepartments')}
          options={departmentOptions}
          value={departmentId}
          onChange={pickDepartment}
          className="mt-4"
        />
      ) : null}
      {countryOptions.length ? (
        <FilterChipRow
          label={t('countriesLabel')}
          allLabel={t('allCountries')}
          options={countryOptions}
          value={country}
          onChange={pickCountry}
          className="mt-2"
        />
      ) : null}

      {isLoading ? (
        <div aria-busy="true" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-card" />
          ))}
        </div>
      ) : isError && !companies.length ? (
        <div className="mt-6 flex flex-col items-start gap-3">
          <p className="text-slate">{t('unavailable')}</p>
          <button type="button" onClick={() => void refetch()} className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
            {tc('retry')}
          </button>
        </div>
      ) : companies.length ? (
        <>
          <ul className={`mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${isPlaceholderData ? 'opacity-60' : ''}`}>
            {companies.map((c) => (
              <li key={c.id} className="min-w-0">
                <CompanyDirectoryCard company={c} />
              </li>
            ))}
          </ul>
          {hasNextPage ? (
            <div className="mt-8 flex flex-col items-center gap-3">
              {isFetchNextPageError && !isFetchingNextPage ? (
                <p role="alert" className="text-sm text-slate">{tc('loadMoreError')}</p>
              ) : null}
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
              >
                {isFetchingNextPage ? tc('loading') : isFetchNextPageError ? tc('retry') : tc('loadMore')}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-6 text-slate">{q ? t('noMatch', { q }) : filtered ? t('noFilterMatch') : t('empty')}</p>
      )}
    </section>
  );
};
