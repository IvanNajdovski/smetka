'use client';

import { useMemo, useState } from 'react';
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

// /companies: every maker and distributor with a page, most products first,
// "Load more" for the next page, a name search (either script), department
// chips (counts and brand tiles then cover that department) and country chips.
export const CompanyDirectoryPage = () => {
  const t = useTranslations('CompanyDirectory');
  const tc = useTranslations('Common');
  const locale = useLocale();
  const localName = useLocalName();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>();
  const [country, setCountry] = useState<string>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isPlaceholderData, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCompanyDirectoryInfiniteQuery(q, departmentId, country);

  const companies = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total;
  const departmentOptions = useMemo(
    () =>
      (data?.pages[0]?.departments ?? []).map((d) => ({
        id: d.id,
        label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }),
        count: d.companyCount,
      })),
    [data, localName],
  );
  const countryOptions = useMemo(
    () => (data?.pages[0]?.countries ?? []).map((c) => ({ id: c.country, label: countryName(c.country, locale), count: c.companyCount })),
    [data, locale],
  );
  const filtered = Boolean(q || departmentId || country);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-slate">{t('subtitle')}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput value={search} onChange={setSearch} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="w-full max-w-md" />
        {total !== undefined ? (
          <p aria-live="polite" className="text-sm text-slate">
            {filtered ? t('found', { count: total }) : t('count', { count: total })}
          </p>
        ) : null}
      </div>

      {departmentOptions.length ? (
        <FilterChipRow
          label={t('departmentsLabel')}
          allLabel={t('allDepartments')}
          options={departmentOptions}
          value={departmentId}
          onChange={setDepartmentId}
          className="mt-4"
        />
      ) : null}
      {countryOptions.length ? (
        <FilterChipRow
          label={t('countriesLabel')}
          allLabel={t('allCountries')}
          options={countryOptions}
          value={country}
          onChange={setCountry}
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
        <p className="mt-6 text-slate">{t('unavailable')}</p>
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
        <p className="mt-6 text-slate">{q ? t('noMatch', { q }) : filtered ? t('noFilterMatch') : t('empty')}</p>
      )}
    </section>
  );
};
