'use client';

import { useMemo, useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { ArrowDownIcon, ArrowLeftIcon, ArrowTopRightOnSquareIcon, MapPinIcon } from '@heroicons/react/20/solid';

import { useChainPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';
import { directionsUrl } from '@/utils/helpers/maps.helpers';

import { Skeleton } from '@smetka/ui';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { ChainNewProducts } from '@/components/lists/chain-new-products/chain-new-products.component';
import { ChainHighlightList } from '@/components/lists/chain-highlight-list/chain-highlight-list.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { OnlineShopCard } from '@/components/cards/online-shop-card/online-shop-card.component';
import { ChainPricePanel } from '@/components/layouts/chain-price-panel/chain-price-panel.component';
import { FlyerLinkList } from '@/components/lists/flyer-link-list/flyer-link-list.component';
import { BrandSpotlight } from '@/components/layouts/brand-spotlight/brand-spotlight.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IChainPageProps } from './chain-page.types';

// MapLibre needs the browser
const StoreMap = dynamic(() => import('@/components/maps/store-map/store-map.component').then((m) => m.StoreMap), {
  ssr: false,
  loading: () => <Skeleton className="h-80 rounded-card lg:h-full lg:min-h-112" />,
});

// /chains/[slug]: a header in the chain's own colour (logo, name, store /
// town / product counts, buttons to its products, this week, the map and its website; the
// price panel on its colour on the right, as on its home slide; its flyers
// under the buttons and the website link), its home
// hero highlights, its stores on a map beside a list (a town filter; a store
// in the list flies the map there, a pin picks its store in the list, each
// with directions), then
// everything it sells on the compare list and its brands. The flyers'
// #flyers is where the home slide's flyer link lands.
export const ChainPage = ({ chainSlug, initialData }: IChainPageProps) => {
  const t = useTranslations('ChainPage');
  const tc = useTranslations('ChainHero');
  const locale = useLocale();
  const { data, isLoading, isFetching, refetch } = useChainPageQuery(chainSlug, initialData);
  const listRef = useRef<HTMLUListElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [city, setCity] = useState<string | undefined>();
  const [selectedId, setSelectedId] = useState<string | undefined>();

  const stores = useMemo(() => (data?.stores ?? []).filter((s) => !city || s.city === city), [data, city]);

  const pickCity = (next: string | undefined) => {
    setCity(next);
    setSelectedId(undefined);
  };
  // a pin picked a store: bring it into view in the list
  const pickFromMap = (id: string) => {
    setSelectedId(id);
    listRef.current?.querySelector(`[data-store="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  // its popup was closed; a click on another pin has already picked that one
  const dismissStore = (id: string) => setSelectedId((current) => (current === id ? undefined : current));
  // the list picked a store: on a phone the map above it may be off screen
  const pickFromList = (id: string) => {
    setSelectedId(id);
    mapRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  if (isLoading) {
    return (
      <section aria-busy="true" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <Skeleton className="mt-8 h-48 rounded-card" />
        <Skeleton className="mt-10 h-96 rounded-card" />
      </section>
    );
  }
  // a failed refresh keeps what's loaded: only no data at all is an error
  if (!data) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <p className="text-slate">{t('unavailable')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
          >
            {t('retry')}
          </button>
          <Link
            href="/chains"
            className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('allChains')}
          </Link>
        </div>
      </section>
    );
  }

  const { chain } = data;
  const hasPins = stores.some((s) => s.lat !== undefined && s.lng !== undefined);
  // the chain's own colour (chains.brand_color) tints the header, as on the home hero
  const hasPrices = Boolean(data.priceLevel || data.priceMoves);
  const accent = { '--chain': chain.brandColor ?? 'var(--color-teal)' } as CSSProperties;
  const stats = [
    { label: t('statStores'), value: data.stores.length },
    { label: t('statTowns'), value: data.cities.length },
    { label: t('statProducts'), value: chain.productCount ?? 0 },
  ].filter((s) => s.value > 0);

  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 max-sm:[--product-row-margin:-1rem] sm:px-6">
        <Link href="/chains" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('allChains')}
        </Link>

        <header
          style={accent}
          className="relative isolate -mx-4 mt-4 overflow-hidden border-y border-line sm:mx-0 sm:rounded-card sm:border-x bg-[color-mix(in_oklab,var(--chain)_7%,var(--color-background))]"
        >
          <div aria-hidden className="h-1.5 bg-(--chain)" />
          <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-10">
            <div className="flex min-w-0 flex-col gap-6">
              <div className="flex items-center gap-4 sm:gap-5">
                <span className={`flex size-20 shrink-0 items-center justify-center rounded-card border border-line p-2.5 shadow-lg shadow-ink/10 sm:size-24 ${logoPlateClass(chain.logoOnDark)}`}>
                  {chain.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img src={resolveAssetUrl(chain.logoUrl)} alt={tc('logoAlt', { chain: chain.name })} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span aria-hidden className="text-3xl font-semibold">
                      {chain.name.charAt(0)}
                    </span>
                  )}
                </span>
                <div className="min-w-0">
                  <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{chain.name}</h1>
                  <p className="mt-1 text-sm text-slate">{t('tagline', { chain: chain.name })}</p>
                </div>
              </div>

              {stats.length ? (
                <dl className="flex gap-2 sm:gap-3">
                  {stats.map((s) => (
                    <div key={s.label} className="min-w-0 flex-1 rounded-control border border-line bg-surface/80 px-3 py-2.5 sm:px-4 sm:py-3">
                      <dt className="text-xs text-slate">{s.label}</dt>
                      <dd className="mt-0.5 text-xl font-semibold tracking-tight text-foreground tabular-nums sm:text-2xl">
                        {s.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <a
                  href="#products"
                  className="inline-flex items-center justify-center gap-1.5 rounded-control bg-ink px-2 py-2.5 text-[13px] sm:px-4 sm:text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {t('viewProducts')}
                  <ArrowDownIcon aria-hidden className="size-4" />
                </a>
                {data.highlights.length ? (
                  <a
                    href="#this-week"
                    className="inline-flex items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-2 py-2.5 text-[13px] sm:px-4 sm:text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('viewThisWeek')}
                  </a>
                ) : null}
                {data.stores.length ? (
                  <a
                    href="#stores-heading"
                    className="inline-flex items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-2 py-2.5 text-[13px] sm:px-4 sm:text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    <MapPinIcon aria-hidden className="size-4 text-ink-2" />
                    {t('findStore')}
                  </a>
                ) : null}
                {chain.websiteUrl ? (
                  <a
                    href={chain.websiteUrl}
                    data-umami-event="chain-website"
                    data-umami-event-chain={chain.slug}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-2 py-2.5 text-[13px] sm:px-4 sm:text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('website')}
                    <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 text-ink-2" />
                  </a>
                ) : null}
              </div>

              {data.flyers?.length ? (
                <section id="flyers" aria-labelledby="flyers-heading" className="scroll-mt-24 border-t border-line pt-4">
                  <h2 id="flyers-heading" className="mb-2.5 text-xs font-medium tracking-wide text-slate uppercase">
                    {t('flyersTitle', { chain: chain.name })}
                  </h2>
                  <FlyerLinkList flyers={data.flyers} chainName={chain.name} chainSlug={chainSlug} />
                </section>
              ) : null}
            </div>

            <div
              className={`relative min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface ${
                hasPrices ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {/* one box on the chain's colour, as on its home slide: its price
                  level and this week's shelf price moves; a chain with neither
                  shows its logo (from lg; on a phone it sits beside the name).
                  The flyers sit under the buttons on the left. */}
              <div aria-hidden className="absolute inset-0 bg-(--chain)/10" />
              {hasPrices ? (
                <ChainPricePanel chainSlug={chain.slug} priceLevel={data.priceLevel} priceMoves={data.priceMoves} />
              ) : (
                <div aria-hidden className="relative hidden min-h-64 flex-1 items-center justify-center lg:flex">
                  {chain.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img
                      src={resolveAssetUrl(chain.logoUrl)}
                      alt=""
                      className={`h-28 w-56 rounded-card p-5 ${logoPlateClass(chain.logoOnDark)} object-contain shadow-lg shadow-ink/10`}
                    />
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </header>

        <div id="this-week" className="mt-10 mb-6 scroll-mt-20">
          <h2 className="text-xl font-semibold tracking-tight">{t('thisWeek', { chain: chain.name })}</h2>
          {data.day ? <p className="text-sm text-slate">{tc('source', { day: formatDay(data.day, locale) })}</p> : null}
        </div>
        {data.highlights.length ? (
          <ChainHighlightList highlights={data.highlights} chainSlug={chain.slug} />
        ) : (
          <p className="text-slate">{t('noHighlights', { chain: chain.name })}</p>
        )}
        <ChainNewProducts chainSlug={chain.slug} chainName={chain.name} className="mt-6 border-t border-line pt-6" />

        {data.onlineShop ? <OnlineShopCard shop={data.onlineShop} chainName={chain.name} chainSlug={chain.slug} /> : null}

        {data.stores.length ? (
          <section aria-labelledby="stores-heading" className="mt-14">
            <h2 id="stores-heading" className="mb-4 scroll-mt-20 text-xl font-semibold tracking-tight">
              {t('storesTitle')}
            </h2>
            {data.cities.length > 1 ? (
              <FilterChipRow
                label={t('filterTowns')}
                allLabel={t('all')}
                options={data.cities.map((c) => ({ id: c.city, label: c.city, count: c.count }))}
                value={city}
                onChange={pickCity}
                className="mb-4"
              />
            ) : null}
            <div className="grid gap-4 lg:h-112 lg:grid-cols-[minmax(0,1fr)_20rem]">
              {hasPins ? (
                <div ref={mapRef} className="min-w-0 scroll-mt-20">
                  <StoreMap stores={stores} selectedId={selectedId} onSelect={pickFromMap} onDismiss={dismissStore} />
                </div>
              ) : (
                <p className="flex h-40 items-center justify-center rounded-card border border-line text-sm text-slate lg:h-full">
                  {t('mapSoon')}
                </p>
              )}
              <ul ref={listRef} aria-label={t('storeListLabel', { chain: chain.name })} className="max-h-96 divide-y divide-line overflow-y-auto rounded-card border border-line bg-surface lg:max-h-none">
                {stores.map((s) => {
                  const onMap = s.lat !== undefined && s.lng !== undefined;
                  // a chain and store name alone could lead anywhere
                  const canFind = (onMap && !s.approximate) || Boolean(s.address || s.city);
                  return (
                    <li key={s.id} data-store={s.id} className={`flex items-start ${selectedId === s.id ? 'bg-teal-soft' : ''}`}>
                      <button
                        type="button"
                        disabled={!onMap}
                        aria-pressed={selectedId === s.id}
                        onClick={() => pickFromList(s.id)}
                        className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-2 pl-4 text-left transition-colors hover:bg-teal-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <MapPinIcon aria-hidden className={`mt-0.5 size-4 shrink-0 ${onMap ? 'text-teal' : 'text-line'}`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">{s.name}</span>
                          {s.address || s.city ? (
                            <span className="block text-xs text-slate">{[s.address, s.city].filter(Boolean).join(', ')}</span>
                          ) : null}
                          {onMap && s.approximate ? <span className="block text-xs text-amber">{t('approximate')}</span> : null}
                          {!onMap ? <span className="block text-xs text-slate">{t('notOnMap')}</span> : null}
                        </span>
                      </button>
                      {canFind ? (
                        <a
                          href={directionsUrl({ ...s, chainName: chain.name })}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('directionsTo', { store: s.name })}
                          className="inline-flex shrink-0 items-center gap-1 py-3.5 pr-4 pl-2 text-xs font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal"
                        >
                          {t('directions')}
                          <ArrowTopRightOnSquareIcon aria-hidden className="size-3" />
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ) : null}

        <h2 id="products" className="mt-14 mb-4 scroll-mt-20 text-xl font-semibold tracking-tight">
          {t('products', { chain: chain.name })}
        </h2>
        <CompareProductList chain={chain.slug} label={t('products', { chain: chain.name })} emptyText={t('empty', { chain: chain.name })} />
      </section>

      <BrandSpotlight chain={{ slug: chain.slug, name: chain.name }} />
    </>
  );
};
