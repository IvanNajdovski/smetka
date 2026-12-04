'use client';

import { useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useCompanyDirectoryInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

import { Skeleton } from '@smetka/ui';
import { CompanyDirectoryCard } from '@/components/cards/company-directory-card/company-directory-card.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';

// /companies: every maker and distributor with a page, most products first,
// "Load more" for the next page, a name search (either script). Signed-in
// users only for now, like the company pages: nothing renders until the
// session is known, and anyone else gets the 404 page.
export const CompanyDirectoryPage = () => {
  const t = useTranslations('CompanyDirectory');
  const tc = useTranslations('Common');
  const { isHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();
  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isLoading, isError, isPlaceholderData, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCompanyDirectoryInfiniteQuery(q, !isResolvingAuth && isAuthenticated);

  const companies = useMemo(() => (data?.pages ?? []).flatMap((p) => p.items), [data]);
  const total = data?.pages[0]?.total;

  if (!isResolvingAuth && !isAuthenticated) notFound();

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

      {isResolvingAuth || isLoading ? (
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
        <p className="mt-6 text-slate">{q ? t('noMatch', { q }) : t('empty')}</p>
      )}
    </section>
  );
};
