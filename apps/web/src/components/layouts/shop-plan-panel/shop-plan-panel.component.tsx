'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTopRightOnSquareIcon, MapIcon } from '@heroicons/react/20/solid';

import { formatDay } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ShopPlanMissingCard } from '@/components/cards/shop-plan-missing-card/shop-plan-missing-card.component';
import { ShopPlanStoreCard } from '@/components/cards/shop-plan-store-card/shop-plan-store-card.component';
import { ShopPlanTripBar } from '@/components/cards/shop-plan-trip-bar/shop-plan-trip-bar.component';
import { ShopRouteMap } from '@/components/maps/shop-route-map/shop-route-map.component';
import { routeUrl } from '@/components/maps/shop-route-map/shop-route-map.helpers';

import { useShownByDefault } from '@/hooks/use-shown-by-default/use-shown-by-default.hook';

import { SHOP_ROUTE_STORAGE_KEY, STORE_TAB_PANEL_ID } from './shop-plan-panel.constants';
import type { IShopPlanPanelProps } from './shop-plan-panel.types';

// The picked store tab's trip (the tabs are at the top of the list,
// layouts/shop-plan-header): its total and how much of the list it covers,
// the map and route, the stops with their products and the Closest toggle,
// and what none of its stores lists. In the list page's Where to buy tab.
export const ShopPlanPanel = ({ shop }: IShopPlanPanelProps) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const { result, plan, trip, savedNote, covered, productCount, stops, start, route, routeLine, offMapNote } = shop;
  const { isShown: showMap, toggle: toggleMap } = useShownByDefault(SHOP_ROUTE_STORAGE_KEY);
  if (!result || !plan || !trip || plan.stores.length === 0) return null;

  return (
    <section
      id={STORE_TAB_PANEL_ID}
      role="tabpanel"
      aria-labelledby={`store-tab-${shop.selectedTab}`}
      className={`flex flex-col gap-4 transition-opacity ${shop.planQuery.isFetching ? 'opacity-60' : ''}`}
    >
      {/* a split trip: its total and which store takes what. A single store's
          total and coverage are already on its picked tab, so no box for it */}
      {trip.stores.length > 1 ? (
      <div className="rounded-card border border-line bg-background px-4 py-3">
        <p className="text-sm text-slate">
          {tl('splitAnswer', { count: plan.stores.length })}
        </p>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatDenars(trip.total, locale)}</p>
          {savedNote ? (
            <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal tabular-nums">{savedNote}</span>
          ) : null}
        </div>
        <p className="mb-3 text-sm text-slate">
          {covered === productCount ? tl('allFound') : tl('someFound', { covered: String(covered), total: String(productCount) })}
        </p>
        <ShopPlanTripBar stores={stops} productCount={productCount} />
      </div>
      ) : null}

      <div className="isolate flex flex-col gap-2">
        {showMap ? <ShopRouteMap stores={stops} start={start} path={route?.path} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-slate">{routeLine}</span>
          <span className="flex items-center gap-1">
          <button
            type="button"
            aria-expanded={showMap}
            onClick={toggleMap}
            className="inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
          >
            <MapIcon aria-hidden className="size-4" />
            {showMap ? tl('hideRoute') : tl('showRoute')}
          </button>
          <a
            href={routeUrl(stops)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
          >
            {t('googleRoute')}
            <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
          </a>
          </span>
        </div>
        {offMapNote ? <p className="text-sm text-slate">{offMapNote}</p> : null}
      </div>

      <ol className="flex flex-col gap-2" aria-label={t('storesToVisit')}>
        {stops.map((store, i) => (
          <li key={store.storeId}>
            <ShopPlanStoreCard
              store={store}
              planStore={shop.planStoreOf(store)}
              closestNote={shop.closestNote(shop.planStoreOf(store))}
              position={i + 1}
              productCount={productCount}
              isClosest={shop.closestChains.includes(store.chain.id)}
              onToggleClosest={() => shop.toggleClosest(store.chain.id)}
            />
          </li>
        ))}
      </ol>
      {trip.missing.length > 0 ? <ShopPlanMissingCard items={trip.missing} storeCount={plan.stores.length} /> : null}
      {result.day ? <p className="text-xs text-slate">{t('pricesFrom', { day: formatDay(result.day, locale) })}</p> : null}
    </section>
  );
};
