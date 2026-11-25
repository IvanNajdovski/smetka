'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useLandingDealsInfiniteQuery, useLandingDealsQuery } from '@/api/queries/landing/landing.queries';

import { ProductCard } from '@/components/cards/product-card/product-card.component';
import { Skeleton } from '@smetka/ui';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { ALL_FILTER_ID } from './deals-section.constants';

// the home page's deals: this week's promotions across every chain, each
// product where it's cheapest (its card lists every chain's price), with a
// quick filter per department ("All" mixes them), twelve at a time with
// "Load more"; then every other product in the filter, to compare prices,
// a page at a time
export const DealsSection = () => {
  const t = useTranslations('Deals');
  const tc = useTranslations('Common');
  const localName = useLocalName();
  const [filterId, setFilterId] = useState(ALL_FILTER_ID);
  const { data, isLoading } = useLandingDealsQuery();
  const dealsQuery = useLandingDealsInfiniteQuery({ departmentId: filterId === ALL_FILTER_ID ? undefined : filterId });

  const departments = useMemo(() => data?.departments ?? [], [data]);
  const deals = useMemo(() => dealsQuery.data?.pages.flatMap((p) => p.items) ?? [], [dealsQuery.data]);
  const total = dealsQuery.data?.pages[0]?.total ?? 0;
  const filters = [
    { id: ALL_FILTER_ID, label: t('all') },
    ...departments.map((d) => ({ id: d.id, label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }) })),
  ];
  const dealIds = useMemo(() => new Set(deals.map((d) => d.goldProductId)), [deals]);
  const filterLabel = filters.find((f) => f.id === filterId)?.label ?? t('all');

  if (isLoading || dealsQuery.isPending) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
        <Skeleton className="h-8 w-64" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-96 rounded-card" />
          ))}
        </div>
      </section>
    );
  }
  if (!departments.length) return null;

  return (
    <section aria-labelledby="deals-heading" className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <h2 id="deals-heading" className="text-2xl font-semibold tracking-tight">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-slate">{t('subtitle')}</p>

      <div role="group" aria-label={t('filterLabel')} className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {filters.map((f) => {
          const active = f.id === filterId;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilterId(f.id)}
              className={`shrink-0 rounded-chip border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                active ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-ink-2 hover:border-ink-2/40'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      <ul className="mt-6 grid grid-cols-2 items-start gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {deals.map((deal) => (
          <li key={`${deal.goldProductId}-${deal.chain.id}`}>
            <ProductCard product={deal} offers={deal.offers} />
          </li>
        ))}
      </ul>

      {dealsQuery.hasNextPage ? (
        <div className="mt-6 flex flex-col items-center gap-2">
          <p className="text-xs text-slate">
            {tc('showing', { shown: deals.length, total })}
          </p>
          <button
            type="button"
            onClick={() => dealsQuery.fetchNextPage()}
            disabled={dealsQuery.isFetchingNextPage}
            className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
          >
            {dealsQuery.isFetchingNextPage ? tc('loading') : tc('loadMore')}
          </button>
        </div>
      ) : null}

      <div className="mt-14 border-t border-line pt-10">
        <h3 id="compare-heading" className="text-xl font-semibold tracking-tight">
          {filterId === ALL_FILTER_ID ? t('compareAll') : t('compareDepartment', { department: filterLabel })}
        </h3>
        <p className="mt-1 mb-6 text-sm text-slate">
          {t('compareSubtitle')}
        </p>
        <CompareProductList
          departmentId={filterId === ALL_FILTER_ID ? undefined : filterId}
          excludeIds={dealIds}
          label={filterId === ALL_FILTER_ID ? t('everyProduct') : t('allInDepartment', { department: filterLabel })}
        />
      </div>
    </section>
  );
};
