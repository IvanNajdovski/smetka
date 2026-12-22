'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  useLandingDealsInfiniteQuery,
  useLandingDealsQuery,
  useLandingProductsInfiniteQuery,
} from '@/api/queries/landing/landing.queries';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { DebouncedSearchInput } from '@/components/inputs/debounced-search-input/debounced-search-input.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { Skeleton } from '@smetka/ui';

import {
  ALL_FILTER_ID,
  PRODUCTS_PROMOTIONS_HASH,
  PRODUCTS_TABS,
  ProductsTabEnum,
  SHOW_PROMOTIONS_EVENT,
} from './products-section.constants';

// the home page's products: three tabs over one grid. "Promotions" is this
// week's deals, each at the chain where it's cheapest; "New" is products
// new to the market (first listed at any chain in the last 30 days, newest
// first); "All products" is every comparable product (promotions first). The department chips and
// the name search (either script) stay when switching tabs; only the
// visible tab's list is fetched.
export const ProductsSection = () => {
  const t = useTranslations('Deals');
  const localName = useLocalName();
  const [tab, setTab] = useState(ProductsTabEnum.Promotions);
  const [filterId, setFilterId] = useState(ALL_FILTER_ID);
  const [debounced, setDebounced] = useState('');

  // the footer's link (or a shared /#todays-promotions URL): Promotions, all departments
  useEffect(() => {
    const showPromotions = () => {
      setTab(ProductsTabEnum.Promotions);
      setFilterId(ALL_FILTER_ID);
    };
    if (window.location.hash === `#${PRODUCTS_PROMOTIONS_HASH}`) showPromotions();
    window.addEventListener(SHOW_PROMOTIONS_EVENT, showPromotions);
    return () => window.removeEventListener(SHOW_PROMOTIONS_EVENT, showPromotions);
  }, []);
  const { data, isLoading } = useLandingDealsQuery();

  const departmentId = filterId === ALL_FILTER_ID ? undefined : filterId;
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const dealsQuery = useLandingDealsInfiniteQuery({ departmentId, q, enabled: tab === ProductsTabEnum.Promotions });
  const allQuery = useLandingProductsInfiniteQuery({ departmentId, q, enabled: tab === ProductsTabEnum.All });
  const newQuery = useLandingProductsInfiniteQuery({ departmentId, q, fresh: true, enabled: tab === ProductsTabEnum.New });
  const active =
    tab === ProductsTabEnum.Promotions ? dealsQuery : tab === ProductsTabEnum.New ? newQuery : allQuery;

  const departments = useMemo(() => data?.departments ?? [], [data]);
  const products = useMemo(() => active.data?.pages.flatMap((p) => p.items) ?? [], [active.data]);
  useTrackSearch(q, `home-${tab}`, active.data?.pages[0]?.total, !active.isFetching && !active.isPlaceholderData);
  const filters = [
    { id: ALL_FILTER_ID, label: t('all') },
    ...departments.map((d) => ({ id: d.id, label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }) })),
  ];
  const filterLabel = filters.find((f) => f.id === filterId)?.label ?? t('all');
  const gridLabel =
    tab === ProductsTabEnum.Promotions
      ? departmentId
        ? t('dealsIn', { department: filterLabel })
        : t('tabs.promotions')
      : tab === ProductsTabEnum.New
        ? departmentId
          ? t('newInDepartment', { department: filterLabel })
          : t('tabs.new')
        : departmentId
          ? t('allInDepartment', { department: filterLabel })
          : t('everyProduct');

  if (isLoading) {
    return (
      <section id={PRODUCTS_PROMOTIONS_HASH} className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 pb-16 sm:px-6">
        <Skeleton className="h-8 w-64" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-96 rounded-card" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      id={PRODUCTS_PROMOTIONS_HASH}
      aria-labelledby="products-heading"
      className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 pb-16 sm:px-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="products-heading" className="text-2xl font-semibold tracking-tight">
            {t('title')}
          </h2>
          <p className="mt-1 text-sm text-slate">{t(`subtitle.${tab}`)}</p>
        </div>
        <div role="tablist" aria-label={t('tabsLabel')} className="grid w-full shrink-0 grid-cols-3 rounded-control border border-line bg-surface p-0.5 sm:flex sm:w-auto">
          {PRODUCTS_TABS.map((key) => {
            const selected = key === tab;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="products-panel"
                onClick={() => {
                  if (key !== tab) AnalyticsServices.track(AnalyticsEventEnum.ProductsTab, { tab: key });
                  setTab(key);
                }}
                className={`rounded-control px-1 py-1.5 text-center text-[13px] font-medium whitespace-nowrap transition-colors sm:px-4 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                  selected ? 'bg-ink text-paper' : 'text-ink-2 hover:text-foreground'
                }`}
              >
                {t(`tabs.${key}`)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-4">
        <DebouncedSearchInput
          onSearch={setDebounced}
          delayMs={SEARCH_DEBOUNCE_MS}
          label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          className="max-w-md"
        />
        {departments.length ? (
          <FilterChipRow
            options={filters}
            value={filterId}
            onChange={(id) => setFilterId(id ?? ALL_FILTER_ID)}
            label={t('filterLabel')}
          />
        ) : null}
      </div>

      <div id="products-panel" role="tabpanel" aria-labelledby="products-heading" className="mt-6">
        <ProductGrid
          products={products}
          label={gridLabel}
          isLoading={active.isPending}
          isError={active.isError}
          isLoadMoreError={active.isFetchNextPageError}
          onRetry={() => void active.refetch()}
          isStale={active.isPlaceholderData}
          total={active.data?.pages[0]?.total ?? 0}
          hasNextPage={active.hasNextPage}
          isFetchingNextPage={active.isFetchingNextPage}
          onLoadMore={() => active.fetchNextPage()}
          emptyText={q ? t('noMatch', { q }) : t(`empty.${tab}`)}
        />
      </div>
    </section>
  );
};
