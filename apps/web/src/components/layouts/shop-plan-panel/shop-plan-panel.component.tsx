'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Select } from '@headlessui/react';
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon, ChevronDownIcon, MapPinIcon, SparklesIcon } from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';
import { ShopPlanAreaEnum, type IShopPlan, type IShopPlanStore } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import { useShopPlanQuery, useShopRouteQuery, useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { formatDay } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ShopPlanMissingCard } from '@/components/cards/shop-plan-missing-card/shop-plan-missing-card.component';
import { ShopPlanStoreCard } from '@/components/cards/shop-plan-store-card/shop-plan-store-card.component';
import { ShopRouteMap } from '@/components/maps/shop-route-map/shop-route-map.component';
import { isPinned, routeKm, routeOrder, routeUrl } from '@/components/maps/shop-route-map/shop-route-map.helpers';

import {
  GEOLOCATION_OPTIONS,
  PLAN_DEBOUNCE_MS,
  SHOP_MAX_KM_DEFAULT,
  SHOP_MAX_KM_OPTIONS,
  SHOP_MAX_KM_STORAGE_KEY,
  SHOP_TOWN_STORAGE_KEY,
  SHOP_WHERE_STORAGE_KEY,
} from './shop-plan-panel.constants';
import { roundCoordinate, shareOut, splitOptions } from './shop-plan-panel.helpers';
import type { IShopPlanPanelProps, TShopLocation, TShopMaxKm } from './shop-plan-panel.types';
import { ShopPlanOtherStores } from '@/components/lists/shop-plan-other-stores/shop-plan-other-stores.component';

// The shopping list's "Where to buy": one answer, the cheapest single store
// near the visitor (or in a town), with its total; one extra line when
// splitting finds what one store lacks (with the fewest stores), one more
// when a bigger split saves real money; under one store, every other
// chain's store compared with it.
// Each product goes only to a store whose own list has it. The visitor's
// location is the default, asked for when the panel opens; a town is the
// fallback (denied or unavailable) and, once picked over the location, is
// remembered and used instead.
export const ShopPlanPanel = ({ items }: IShopPlanPanelProps) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');

  const [town, setTown] = useState<string | undefined>();
  const [location, setLocation] = useState<TShopLocation>({ status: 'idle' });
  const [maxKm, setMaxKm] = useState<TShopMaxKm>(SHOP_MAX_KM_DEFAULT);
  // the split being shown instead of one store
  const [splitKind, setSplitKind] = useState<'finds' | 'saves' | null>(null);
  // chains switched to their nearest store (the cards' Closest toggle)
  const [closestChains, setClosestChains] = useState<string[]>([]);


  const isNearby = location.status === 'found';
  // the plan is asked for again only when what's left or a quantity changed,
  // once the taps settle
  const sentKey = useDebounce(items.map((i) => `${i.id}:${i.qty}`).join(','), PLAN_DEBOUNCE_MS);
  const sentItems = sentKey
    ? sentKey.split(',').map((pair) => {
        const [id, qty] = pair.split(':');
        return { id, qty: Number(qty) };
      })
    : [];
  const input: TShopPlanInput | undefined =
    sentItems.length === 0
      ? undefined
      : isNearby
        ? { lat: location.lat, lng: location.lng, maxKm, items: sentItems }
        : town
          ? { town, items: sentItems }
          : undefined;
  const planQuery = useShopPlanQuery(input);
  const result = input ? planQuery.data : undefined;
  const towns = useShopTownsQuery(true);

  const options = result ? splitOptions(result.plans) : {};
  const split = splitKind ? options[splitKind] : undefined;
  const isSplit = split !== undefined;
  const plan: IShopPlan | undefined = split ? split.plan : result?.plans[0];
  const products = result?.products ?? [];
  const trip =
    !plan || !plan.stores.some((s) => s.closest && closestChains.includes(s.chain.id))
      ? plan
      : {
          ...plan,
          ...shareOut(
            plan.stores.map((s) => (s.closest && closestChains.includes(s.chain.id) ? s.closest : s)),
            products,
          ),
        };
  const start = isNearby ? { lat: location.lat, lng: location.lng } : undefined;

  // what flipping one stop's Closest toggle changes in the total
  const closestNote = (planStore: IShopPlanStore): string | undefined => {
    if (!planStore.closest || !plan || !trip) return undefined;
    const isOn = closestChains.includes(planStore.chain.id);
    const chains = isOn ? closestChains.filter((c) => c !== planStore.chain.id) : [...closestChains, planStore.chain.id];
    const flipped = shareOut(
      plan.stores.map((s) => (s.closest && chains.includes(s.chain.id) ? s.closest : s)),
      products,
    );
    const diff = Math.round(((isOn ? trip.total : flipped.total) - (isOn ? flipped.total : trip.total)) * 100) / 100;
    return diff > 0
      ? t('closestMore', { amount: formatDenars(diff, locale) })
      : diff < 0
        ? t('closestLess', { amount: formatDenars(-diff, locale) })
        : t('samePrice');
  };

  const straight = routeOrder(trip?.stores ?? [], start);
  const pinnedStops = straight.filter(isPinned);
  const route = useShopRouteQuery(
    pinnedStops.length > 0 && (start || pinnedStops.length > 1)
      ? { start, stops: pinnedStops.map((s) => ({ lat: s.lat, lng: s.lng })) }
      : undefined,
  ).data?.route;
  const stops = route ? [...route.order.map((i) => pinnedStops[i]), ...straight.filter((s) => !isPinned(s))] : straight;
  const stopsKm = routeKm(stops, start);
  // the cards' numbers of stores without an exact pin: off the map and out
  // of the drive time, so both say so
  const offMap = stops.flatMap((s, i) => (isPinned(s) ? [] : [i + 1]));
  const onMap = stops.length - offMap.length;
  const routeTo = offMap.length ? ` ${t('routeToStores', { count: onMap })}` : '';
  const routeLine = route
    ? t(start ? 'routeCarFromYou' : 'routeCar', { min: String(route.durationMin), km: route.distanceKm.toLocaleString(locale) }) +
      routeTo
    : stopsKm >= 0.1
      ? t(start ? 'routeLineFromYou' : 'routeLineBetween', { km: stopsKm.toLocaleString(locale, { maximumFractionDigits: 1 }) }) +
        routeTo
      : null;
  const offMapNote = !offMap.length
    ? null
    : onMap === 0
      ? stops.length === 1
        ? t('offMapOne')
        : t('offMapAll')
      : t('offMapSome', { count: offMap.length, stores: offMap.join(` ${t('and')} `) });
  const planStoreOf = (shown: IShopPlanStore) => plan?.stores.find((s) => s.chain.id === shown.chain.id) ?? shown;
  const productCount = products.length;
  const covered = trip ? productCount - trip.missing.length : 0;

  // a new answer (place or list) starts from one store with no switches
  const resetView = () => {
    setSplitKind(null);
    setClosestChains([]);
  };

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocation({ status: 'unavailable' });
      return;
    }
    setLocation({ status: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resetView();
        setLocation({
          status: 'found',
          lat: roundCoordinate(position.coords.latitude),
          lng: roundCoordinate(position.coords.longitude),
        });
      },
      () => setLocation({ status: 'unavailable' }),
      GEOLOCATION_OPTIONS,
    );
  };

  const pickTown = (value: string) => {
    resetView();
    setTown(value);
    setLocation({ status: 'idle' });
    LocalStorageService.set(SHOP_TOWN_STORAGE_KEY, value);
    LocalStorageService.set(SHOP_WHERE_STORAGE_KEY, 'town');
  };

  const locateMe = () => {
    LocalStorageService.delete(SHOP_WHERE_STORAGE_KEY);
    locate();
  };

  useEffect(() => {
    // after hydration: the remembered town (the fallback), then the
    // location unless the visitor chose a town over it
    // eslint-disable-next-line react-hooks/set-state-in-effect -- remembered browser values, once
    setTown(LocalStorageService.get(SHOP_TOWN_STORAGE_KEY));
    const savedKm = Number(LocalStorageService.get(SHOP_MAX_KM_STORAGE_KEY));
    const km = SHOP_MAX_KM_OPTIONS.find((o) => o === savedKm);
    if (km) setMaxKm(km);
    if (LocalStorageService.get(SHOP_WHERE_STORAGE_KEY) !== 'town') locate();
    // once, on open
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // counted once per answer, without products or place
  const answeredKey = result ? `${result.area}|${result.day}|${productCount}` : undefined;
  useEffect(() => {
    if (!answeredKey || !result) return;
    AnalyticsServices.track(AnalyticsEventEnum.ListPlan, { area: result.area, items: productCount });
    // once per answer
  }, [answeredKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const areaLine =
    result?.area === ShopPlanAreaEnum.Nearby
      ? result.town
        ? t('nearYouIn', { town: result.town, km: String(result.radiusKm) })
        : t('nearYouWithin', { km: String(result.radiusKm) })
      : result?.town
        ? t('storesIn', { town: result.town })
        : null;

  return (
    <section aria-labelledby="where-to-buy" className="flex flex-col gap-4">
      <h2 id="where-to-buy" className="text-lg font-semibold tracking-tight">
        {tl('whereToBuy')}
      </h2>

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
                  onClick={() => {
                    resetView();
                    setMaxKm(km);
                    LocalStorageService.set(SHOP_MAX_KM_STORAGE_KEY, String(km));
                  }}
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
              onClick={() => {
                resetView();
                setLocation({ status: 'idle' });
                LocalStorageService.set(SHOP_WHERE_STORAGE_KEY, 'town');
              }}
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
                onChange={(e) => pickTown(e.target.value)}
                className="appearance-none rounded-control border border-line bg-surface py-2 pr-8 pl-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-teal"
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
              <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-2.5 right-2 size-4 text-slate" />
            </div>
            <span className="text-slate">{tl('or')}</span>
            <button
              type="button"
              onClick={locateMe}
              disabled={location.status === 'locating'}
              className="inline-flex items-center gap-1 rounded-control px-2 py-2 font-medium text-teal hover:bg-teal-soft disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-teal"
            >
              <MapPinIcon aria-hidden className="size-4" />
              {location.status === 'locating' ? t('locating') : t('useLocation')}
            </button>
            {location.status === 'unavailable' ? <span className="w-full text-slate">{t('noLocation')}</span> : null}
          </>
        )}
      </div>

      {planQuery.isError ? <FormBanner tone="error">{t('error')}</FormBanner> : null}
      {!input ? (
        <p className="text-sm text-slate">{tl('pickPlace')}</p>
      ) : !result ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
        </div>
      ) : !plan || !trip || plan.stores.length === 0 ? (
        <p className="text-sm text-slate">
          {isNearby && maxKm < SHOP_MAX_KM_OPTIONS[SHOP_MAX_KM_OPTIONS.length - 1]
            ? tl('noStoresWithin', { km: String(maxKm) })
            : t('noStores')}
        </p>
      ) : (
        <div className={`flex flex-col gap-4 transition-opacity ${planQuery.isFetching ? 'opacity-60' : ''}`}>
          {/* the answer: the total, and how much of the list it covers */}
          <div className="rounded-card border border-line bg-background px-4 py-3">
            <p className="text-sm text-slate">
              {isSplit
                ? tl('splitAnswer', { count: plan.stores.length })
                : tl('oneStoreAnswer', { store: plan.stores[0].chain.name })}
            </p>
            <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatDenars(trip.total, locale)}</p>
            <p className="text-sm text-slate">
              {covered === productCount ? tl('allFound') : tl('someFound', { covered: String(covered), total: String(productCount) })}
            </p>
          </div>

          {/* back to one store, and the splits worth it: fewest stores that
              find the most, and a bigger one only when it saves real money */}
          {isSplit ? (
            <button
              type="button"
              onClick={resetView}
              className="inline-flex items-center gap-1.5 self-start rounded-control px-2 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <ArrowLeftIcon aria-hidden className="size-4" />
              {tl('backToOne', { amount: formatDenars(result.plans[0].total, locale) })}
            </button>
          ) : null}
          {(['finds', 'saves'] as const).map((kind) => {
            const option = options[kind];
            if (!option || kind === splitKind) return null;
            const stores = option.plan.stores.length;
            const label =
              kind === 'finds'
                ? tl('splitMore', { count: option.more, stores, amount: formatDenars(option.plan.total, locale) })
                : options.finds
                  ? tl('splitSavesMore', { amount: formatDenars(option.saved, locale), stores })
                  : tl('splitSaves', { amount: formatDenars(option.saved, locale), stores });
            return (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setClosestChains([]);
                  setSplitKind(kind);
                }}
                className="flex items-center gap-3 rounded-card border border-teal/40 bg-teal-soft/40 px-4 py-3 text-left text-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                <SparklesIcon aria-hidden className="size-5 shrink-0 text-teal" />
                <span className="min-w-0 flex-1 text-foreground">{label}</span>
                <span className="shrink-0 font-medium text-teal">{tl('show')}</span>
              </button>
            );
          })}

          <div className="isolate flex flex-col gap-2">
            <ShopRouteMap stores={stops} start={start} path={route?.path} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-slate">{routeLine}</span>
              <a
                href={routeUrl(stops)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('googleRoute')}
                <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
              </a>
            </div>
            {offMapNote ? <p className="text-sm text-slate">{offMapNote}</p> : null}
          </div>

          <ol className="flex flex-col gap-2" aria-label={t('storesToVisit')}>
            {stops.map((store, i) => (
              <li key={store.storeId}>
                <ShopPlanStoreCard
                  store={store}
                  planStore={planStoreOf(store)}
                  closestNote={closestNote(planStoreOf(store))}
                  position={i + 1}
                  productCount={productCount}
                  isClosest={closestChains.includes(store.chain.id)}
                  onToggleClosest={() =>
                    setClosestChains((ids) =>
                      ids.includes(store.chain.id) ? ids.filter((x) => x !== store.chain.id) : [...ids, store.chain.id],
                    )
                  }
                />
              </li>
            ))}
          </ol>
          {trip.missing.length > 0 ? <ShopPlanMissingCard items={trip.missing} storeCount={plan.stores.length} /> : null}
          {!isSplit && trip.stores[0] ? (
            <ShopPlanOtherStores chosen={trip.stores[0]} others={result.others ?? []} products={products} />
          ) : null}
          {result.day ? <p className="text-xs text-slate">{t('pricesFrom', { day: formatDay(result.day, locale) })}</p> : null}
        </div>
      )}
    </section>
  );
};
