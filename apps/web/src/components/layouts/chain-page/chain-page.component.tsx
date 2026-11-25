'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon, MapPinIcon } from '@heroicons/react/20/solid';

import { useChainPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { FilterChip } from '@/components/inputs/filter-chip/filter-chip.component';
import { ChainHighlightList } from '@/components/lists/chain-highlight-list/chain-highlight-list.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { FlyerList } from '@/components/lists/flyer-list/flyer-list.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IChainPageProps } from './chain-page.types';

// MapLibre needs the browser
const StoreMap = dynamic(() => import('@/components/maps/store-map/store-map.component').then((m) => m.StoreMap), {
  ssr: false,
  loading: () => <Skeleton className="h-80 rounded-card lg:h-full lg:min-h-112" />,
});

// /chains/[slug]: the chain (logo, website, store count, flyers), its home
// hero highlights, its stores on a map beside a list (a town filter; a store
// in the list flies the map there, a pin picks its store in the list), then
// everything it sells on the compare list
export const ChainPage = ({ chainSlug, initialData }: IChainPageProps) => {
  const { data, isLoading, isError } = useChainPageQuery(chainSlug, initialData);
  const [city, setCity] = useState<string | undefined>();
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const listRef = useRef<HTMLUListElement>(null);

  const stores = useMemo(() => (data?.stores ?? []).filter((s) => !city || s.city === city), [data, city]);

  // a pin picked a store: bring it into view in the list
  useEffect(() => {
    if (!selectedId) return;
    listRef.current?.querySelector(`[data-store="${selectedId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedId]);

  if (isLoading) {
    return (
      <section aria-busy="true" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <Skeleton className="mt-8 h-48 rounded-card" />
        <Skeleton className="mt-10 h-96 rounded-card" />
      </section>
    );
  }
  if (isError || !data) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <p className="text-slate">This chain isn&apos;t available right now.</p>
      </section>
    );
  }

  const { chain } = data;
  const pinnedCount = data.stores.filter((s) => s.lat !== undefined).length;

  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Home
        </Link>

        <header className="relative isolate mt-4 overflow-hidden rounded-card border border-line">
          <div aria-hidden className="absolute inset-0 -z-10">
            {chain.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
              <img src={resolveAssetUrl(chain.imageUrl)} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover blur-[3px]" />
            ) : null}
            <div className="absolute inset-0 bg-linear-to-b from-background/95 via-background/85 to-background/70 lg:bg-linear-to-r lg:from-background/95 lg:via-background/85 lg:to-background/30" />
          </div>
          <div className="flex flex-col gap-6 p-5 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-5">
              <span className={`flex size-24 shrink-0 items-center justify-center rounded-card border border-line p-2 shadow-xl shadow-ink/20 ${logoPlateClass(chain.logoOnDark)}`}>
                {chain.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                  <img src={resolveAssetUrl(chain.logoUrl)} alt={`${chain.name} logo`} className="max-h-full max-w-full object-contain" />
                ) : (
                  <span aria-hidden className="text-3xl font-semibold">
                    {chain.name.charAt(0)}
                  </span>
                )}
              </span>
              <div className="min-w-0">
                <h1 className="text-3xl font-semibold tracking-tight">{chain.name}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="text-slate">
                    {data.stores.length} {data.stores.length === 1 ? 'store' : 'stores'}
                    {data.cities.length > 1 ? ` in ${data.cities.length} towns` : ''}
                  </span>
                  {chain.websiteUrl ? (
                    <a
                      href={chain.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                    >
                      Website
                      <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5" />
                    </a>
                  ) : null}
                </p>
              </div>
            </div>
            {data.flyers.length ? <FlyerList flyers={data.flyers} chainName={chain.name} /> : null}
          </div>
        </header>

        <div className="mt-10 mb-6">
          <h2 className="text-xl font-semibold tracking-tight">This week at {chain.name}</h2>
          {data.day ? <p className="text-sm text-slate">Prices and promotions from the chains&apos; own lists, {formatDay(data.day)}</p> : null}
        </div>
        {data.highlights.length ? (
          <ChainHighlightList highlights={data.highlights} chainSlug={chain.slug} />
        ) : (
          <p className="text-slate">Nothing stands out at {chain.name} today; its products and prices are below.</p>
        )}

        {data.stores.length ? (
          <section aria-labelledby="stores-heading" className="mt-14">
            <h2 id="stores-heading" className="mb-4 text-xl font-semibold tracking-tight">
              Stores
            </h2>
            {data.cities.length > 1 ? (
              <div role="group" aria-label="Filter stores by town" className="mb-4 flex flex-wrap gap-2">
                <FilterChip label="All" checked={!city} onChange={() => setCity(undefined)} />
                {data.cities.map((c) => (
                  <FilterChip
                    key={c.city}
                    label={`${c.city} · ${c.count}`}
                    checked={city === c.city}
                    onChange={(checked) => setCity(checked ? c.city : undefined)}
                  />
                ))}
              </div>
            ) : null}
            <div className="grid gap-4 lg:h-112 lg:grid-cols-[minmax(0,1fr)_20rem]">
              {pinnedCount ? (
                <StoreMap stores={stores} selectedId={selectedId} onSelect={setSelectedId} />
              ) : (
                <p className="flex h-40 items-center justify-center rounded-card border border-line text-sm text-slate lg:h-full">
                  Store locations are coming soon.
                </p>
              )}
              <ul ref={listRef} aria-label={`${chain.name} stores`} className="max-h-96 divide-y divide-line overflow-y-auto rounded-card border border-line bg-surface lg:max-h-none">
                {stores.map((s) => {
                  const onMap = s.lat !== undefined;
                  return (
                    <li key={s.id} data-store={s.id}>
                      <button
                        type="button"
                        disabled={!onMap}
                        aria-pressed={selectedId === s.id}
                        onClick={() => setSelectedId(s.id)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-teal-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal disabled:cursor-default disabled:hover:bg-transparent aria-pressed:bg-teal-soft"
                      >
                        <MapPinIcon aria-hidden className={`mt-0.5 size-4 shrink-0 ${onMap ? 'text-teal' : 'text-line'}`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">{s.name}</span>
                          {s.address || s.city ? (
                            <span className="block text-xs text-slate">{[s.address, s.city].filter(Boolean).join(', ')}</span>
                          ) : null}
                          {onMap && s.approximate ? <span className="block text-xs text-amber">Approximate location</span> : null}
                          {!onMap ? <span className="block text-xs text-slate">Not on the map yet</span> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ) : null}

        <h2 className="mt-14 mb-4 text-xl font-semibold tracking-tight">Everything at {chain.name}</h2>
        <CompareProductList chain={chain.slug} label={`${chain.name} products`} emptyText={`No ${chain.name} products are priced today.`} />
      </section>
    </>
  );
};
