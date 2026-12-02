'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Select } from '@headlessui/react';
import { ArrowLeftIcon, ArrowsRightLeftIcon, ArrowTopRightOnSquareIcon, ChevronDownIcon, MapPinIcon, SparklesIcon } from '@heroicons/react/20/solid';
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
import { ShopPlanTripBar } from '@/components/cards/shop-plan-trip-bar/shop-plan-trip-bar.component';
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
import { bestAddition, keepAndAdd, roundCoordinate, savingSplit, shareOut } from './shop-plan-panel.helpers';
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
export const ShopPlanPanel = ({ items, onMissingChange }: IShopPlanPanelProps) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');

  const [town, setTown] = useState<string | undefined>();
  const [location, setLocation] = useState<TShopLocation>({ status: 'idle' });
  const [maxKm, setMaxKm] = useState<TShopMaxKm>(SHOP_MAX_KM_DEFAULT);
  // another chain's store kept instead of the one-store answer
  const [viewedStoreId, setViewedStoreId] = useState<string | null>(null);
  // the kept store plus one more for what it lacks
  const [isAdded, setIsAdded] = useState(false);
  // and what the added store sells for less bought there too
  const [isMoved, setIsMoved] = useState(false);
  // the API's bigger split that saves real money
  const [isSaving, setIsSaving] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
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

  const products = result?.products ?? [];
  // the cards' Closest toggles applied to an API plan
  const withClosest = (p: IShopPlan | undefined) =>
    !p || !p.stores.some((s) => s.closest && closestChains.includes(s.chain.id))
      ? p
      : {
          ...p,
          ...shareOut(
            p.stores.map((s) => (s.closest && closestChains.includes(s.chain.id) ? s.closest : s)),
            products,
          ),
        };
  const oneTrip = withClosest(result?.plans[0]);
  // the store the visitor keeps: one from "Other stores", else the answer's
  const viewed = viewedStoreId ? result?.others.find((s) => s.storeId === viewedStoreId) : undefined;
  const kept = viewed ?? oneTrip?.stores[0];
  // one more store for what the kept one lacks
  const addition =
    result && kept ? bestAddition(kept, [result.plans[0].stores[0], ...result.others].filter(Boolean), products) : undefined;
  const keptTrip = viewed && result ? { ...result.plans[0], ...shareOut([viewed], products) } : oneTrip;
  // a bigger split worth it against the kept store (and its addition); only
  // for the answer's own store
  const saving = result && !viewed ? savingSplit(result.plans, addition?.trip ?? (oneTrip as IShopPlan)) : undefined;
  const isSplit = isSaving && saving !== undefined;
  const isKeptPlus = !isSplit && isAdded && addition !== undefined;
  // the kept + added trip with the cheaper products moved to the added store
  const movedTrip = isKeptPlus && kept ? keepAndAdd(kept, addition.store, products, true) : undefined;
  const movable = movedTrip && addition ? movedTrip.stores[1].items.length - addition.trip.stores[1].items.length : 0;
  const moveSaves = movedTrip && addition ? Math.round((addition.trip.total - movedTrip.total) * 100) / 100 : 0;
  const isMovedOn = isMoved && movable > 0;
  // the API plan behind the stops (Closest toggles, cards' plan store)
  const plan: IShopPlan | undefined = isSplit ? saving.plan : result?.plans[0];
  const trip = isSplit
    ? withClosest(saving.plan)
    : isKeptPlus && result
      ? { ...result.plans[0], ...(isMovedOn && movedTrip ? movedTrip : addition.trip) }
      : keptTrip;
  const start = isNearby ? { lat: location.lat, lng: location.lng } : undefined;

  // tell the list which lines the shown trip can't buy (one key, so the
  // effect runs only when that changes)
  const missingKey = trip
    ? `${trip.stores.length === 1 ? trip.stores[0].chain.name : ''}|${trip.missing.map((m) => m.goldProductId).join(',')}`
    : undefined;
  useEffect(() => {
    if (!onMissingChange) return;
    if (missingKey === undefined) return onMissingChange(undefined);
    const [storeName, ids] = missingKey.split('|');
    onMissingChange({ ids: ids ? ids.split(',') : [], ...(storeName ? { storeName } : {}) });
  }, [missingKey, onMissingChange]);

  // what flipping one stop's Closest toggle changes in the total
  const closestNote = (planStore: IShopPlanStore): string | undefined => {
    if (viewed || isKeptPlus || !planStore.closest || !plan || !trip) return undefined;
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
  // what the trip saves, and against what: the split against one store, the
  // moved products against keeping them at the kept store
  const savedNote = isSplit
    ? tl('savedVsOne', { amount: formatDenars(saving.saved, locale), store: result?.plans[0].stores[0].chain.name ?? '' })
    : isKeptPlus && isMovedOn && kept
      ? tl('savedVsKept', { amount: formatDenars(moveSaves, locale) })
      : undefined;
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
  const planStoreOf = (shown: IShopPlanStore) =>
    viewed || isKeptPlus ? shown : (plan?.stores.find((s) => s.chain.id === shown.chain.id) ?? shown);
  const productCount = products.length;
  const covered = trip ? productCount - trip.missing.length : 0;

  // a new answer (place or list) starts from one store with no switches
  const resetView = () => {
    setIsSaving(false);
    setIsAdded(false);
    setIsMoved(false);
    setViewedStoreId(null);
    setClosestChains([]);
  };

  // an "Other stores" row: that store on the map and in the answer (again: back)
  const viewStore = (storeId: string) => {
    setViewedStoreId((current) => (current === storeId ? null : storeId));
    setIsAdded(false);
    setIsSaving(false);
    mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
                : isKeptPlus && kept
                  ? tl('keptPlusOne', { store: kept.chain.name, added: addition.store.chain.name })
                  : viewed
                    ? tl('viewingStore', { store: viewed.chain.name })
                    : tl('oneStoreAnswer', { store: result.plans[0].stores[0].chain.name })}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatDenars(trip.total, locale)}</p>
              {savedNote ? (
                <span className="rounded-full bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal tabular-nums">{savedNote}</span>
              ) : null}
            </div>
            <p className="mb-3 text-sm text-slate">
              {covered === productCount ? tl('allFound') : tl('someFound', { covered: String(covered), total: String(productCount) })}
            </p>
            <ShopPlanTripBar stores={stops} productCount={productCount} />
          </div>

          {/* the way back, then what's worth adding: one store for what the
              kept one lacks (it stays as it is), and the API's bigger split
              only when it saves real money */}
          {isSplit || viewed ? (
            <button type="button" onClick={resetView} className="inline-flex items-center gap-1.5 self-start rounded-control px-2 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal">
              <ArrowLeftIcon aria-hidden className="size-4" />
              {tl('backToCheapest', {
                store: result.plans[0].stores[0].chain.name,
                amount: formatDenars(result.plans[0].total, locale),
              })}
            </button>
          ) : null}
          {isKeptPlus && kept ? (
            <button
              type="button"
              onClick={() => {
                setIsAdded(false);
                setIsMoved(false);
              }} className="inline-flex items-center gap-1.5 self-start rounded-control px-2 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal">
              <ArrowLeftIcon aria-hidden className="size-4" />
              {tl('onlyStore', { store: kept.chain.name, amount: formatDenars(keptTrip?.total ?? 0, locale) })}
            </button>
          ) : null}
          {/* with the second store in the trip, what it sells for less can go there too */}
          {isKeptPlus && kept && movable > 0 ? (
            <button
              type="button"
              aria-pressed={isMovedOn}
              onClick={() => setIsMoved((on) => !on)}
              className="flex items-center gap-3 rounded-card border border-teal/40 bg-teal-soft/40 px-4 py-3 text-left text-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <ArrowsRightLeftIcon aria-hidden className="size-5 shrink-0 text-teal" />
              <span className="min-w-0 flex-1 text-foreground">
                {isMovedOn
                  ? tl('movedCheaper', { count: movable, store: addition.store.chain.name, amount: formatDenars(moveSaves, locale) })
                  : tl('moveCheaper', { count: movable, store: addition.store.chain.name, amount: formatDenars(moveSaves, locale) })}
              </span>
              <span className="shrink-0 font-medium text-teal">{isMovedOn ? tl('keepAt', { store: kept.chain.name }) : tl('move')}</span>
            </button>
          ) : null}
          {!isSplit && !isKeptPlus && addition ? (
            <button
              type="button"
              onClick={() => {
                setClosestChains([]);
                setIsAdded(true);
              }}
              className="flex items-center gap-3 rounded-card border border-teal/40 bg-teal-soft/40 px-4 py-3 text-left text-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <SparklesIcon aria-hidden className="size-5 shrink-0 text-teal" />
              <span className="min-w-0 flex-1 text-foreground">
                {tl('addStoreMore', {
                  count: addition.more,
                  store: addition.store.chain.name,
                  amount: formatDenars(addition.trip.total, locale),
                })}
              </span>
              <span className="shrink-0 font-medium text-teal">{tl('show')}</span>
            </button>
          ) : null}
          {!isSplit && saving ? (
            <button
              type="button"
              onClick={() => {
                setClosestChains([]);
                setIsAdded(false);
                setIsSaving(true);
              }}
              className="flex items-center gap-3 rounded-card border border-teal/40 bg-teal-soft/40 px-4 py-3 text-left text-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <SparklesIcon aria-hidden className="size-5 shrink-0 text-teal" />
              <span className="min-w-0 flex-1 text-foreground">
                {addition
                  ? tl('splitSavesMore', { amount: formatDenars(saving.saved, locale), stores: saving.plan.stores.length })
                  : tl('splitSaves', { amount: formatDenars(saving.saved, locale), stores: saving.plan.stores.length })}
              </span>
              <span className="shrink-0 font-medium text-teal">{tl('show')}</span>
            </button>
          ) : null}

          <div ref={mapRef} className="isolate flex scroll-mt-24 flex-col gap-2">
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
          {!isSplit && oneTrip?.stores[0] ? (
            <ShopPlanOtherStores
              chosen={oneTrip.stores[0]}
              others={result.others ?? []}
              products={products}
              selectedId={viewed?.storeId}
              onSelect={viewStore}
            />
          ) : null}
          {result.day ? <p className="text-xs text-slate">{t('pricesFrom', { day: formatDay(result.day, locale) })}</p> : null}
        </div>
      )}
    </section>
  );
};
