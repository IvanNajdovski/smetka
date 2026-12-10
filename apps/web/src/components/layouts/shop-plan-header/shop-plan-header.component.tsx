'use client';

import { useTranslations } from 'next-intl';
import { Select } from '@headlessui/react';
import { ChevronDownIcon, MapPinIcon } from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';

import { SHOP_MAX_KM_OPTIONS, STORE_TAB_PANEL_ID } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { ShopStoreTabs } from '@/components/navigation/shop-store-tabs/shop-store-tabs.component';

import type { IShopPlanHeaderProps } from './shop-plan-header.types';

// The top of the shopping list: "Where to buy", where (near the visitor, with
// the 1 / 3 / 5 km switch, or a town) and the store tabs. Picking a tab
// prices the list under it at that store; the trip (map, stops) follows the
// list (layouts/shop-plan-panel). On top so a phone picks the store first.
export const ShopPlanHeader = ({ shop, showTitle = true }: IShopPlanHeaderProps) => {
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const { input, result, planQuery, towns, town, location, isNearby, maxKm, areaLine, trip, plan, tabs, selectedTab } = shop;

  return (
    <section aria-label={tl('whereToBuy')} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {showTitle ? <h2 className="text-lg font-semibold tracking-tight">{tl('whereToBuy')}</h2> : null}
        {/* where: the visitor's location (the default), or a town */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {isNearby ? (
            <>
              <MapPinIcon aria-hidden className="size-4 text-teal" />
              <span className="text-ink-2">{areaLine ?? t('nearYou')}</span>
              {/* how far: nothing beyond it is shown */}
              <div role="radiogroup" aria-label={tl('maxDistance')} className="flex rounded-control border border-line p-0.5">
                {SHOP_MAX_KM_OPTIONS.map((km) => (
                  <button
                    key={km}
                    type="button"
                    role="radio"
                    aria-checked={maxKm === km}
                    onClick={() => shop.pickKm(km)}
                    className={`rounded-control px-2.5 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                      maxKm === km ? 'bg-teal text-paper' : 'text-ink-2 hover:text-teal'
                    }`}
                  >
                    {tl('kmShort', { km: String(km) })}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={shop.pickTownInstead}
                className="rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('pickTownInstead')}
              </button>
            </>
          ) : (
            <>
              <div className="relative">
                <Select
                  aria-label={t('yourTown')}
                  value={town ?? ''}
                  onChange={(e) => shop.pickTown(e.target.value)}
                  className="appearance-none rounded-control border border-line bg-surface py-1.5 pr-8 pl-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                >
                  <option value="" disabled>
                    {t('pickTown')}
                  </option>
                  {(towns.data ?? []).map((row) => (
                    <option key={row.town} value={row.town}>
                      {row.town} ({row.stores})
                    </option>
                  ))}
                </Select>
                <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-2 right-2 size-4 text-slate" />
              </div>
              {/* the location as a pin button beside the town (its words from sm up) */}
              <button
                type="button"
                onClick={shop.locateMe}
                disabled={location.status === 'locating'}
                aria-label={t('useLocation')}
                title={location.status === 'unavailable' ? t('noLocation') : t('useLocation')}
                className={`inline-flex items-center gap-1 rounded-control border border-line px-2 py-1.5 font-medium hover:bg-teal-soft ${location.status === 'unavailable' ? 'text-amber' : 'text-teal'} disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-teal sm:border-transparent`}
              >
                <MapPinIcon aria-hidden className="size-4" />
                <span className="hidden sm:inline">{location.status === 'locating' ? t('locating') : t('useLocation')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {planQuery.isError ? <FormBanner tone="error">{t('error')}</FormBanner> : null}
      {!input ? (
        <p className="text-sm text-slate">{tl('pickPlace')}</p>
      ) : !result ? (
        <div className="flex gap-2 overflow-hidden">
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
        </div>
      ) : !plan || !trip || plan.stores.length === 0 ? (
        <p className="text-sm text-slate">
          {isNearby && maxKm < SHOP_MAX_KM_OPTIONS[SHOP_MAX_KM_OPTIONS.length - 1]
            ? tl('noStoresWithin', { km: String(maxKm) })
            : t('noStores')}
        </p>
      ) : (
        <div className={`transition-opacity ${planQuery.isFetching ? 'opacity-60' : ''}`}>
          <ShopStoreTabs tabs={tabs} selectedId={selectedTab} onSelect={shop.selectTab} panelId={STORE_TAB_PANEL_ID} />
        </div>
      )}
    </section>
  );
};
