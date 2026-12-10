'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ShopPlanAreaEnum, type IShopPlan, type IShopPlanStore } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import { useShopPlanQuery, useShopRouteQuery, useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { isPinned, routeKm, routeOrder } from '@/components/maps/shop-route-map/shop-route-map.helpers';
import type { IShopStoreTab } from '@/components/navigation/shop-store-tabs/shop-store-tabs.types';
import {
  GEOLOCATION_OPTIONS,
  MIX_TAB,
  PLAN_DEBOUNCE_MS,
  SHOP_MAX_KM_DEFAULT,
  SHOP_MAX_KM_OPTIONS,
  SHOP_MAX_KM_STORAGE_KEY,
  SHOP_TOWN_STORAGE_KEY,
  SHOP_WHERE_STORAGE_KEY,
} from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { compareStore, roundCoordinate, savingSplit, shareOut } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';
import type { IShopTripSummary, TShopLocation, TShopMaxKm } from '@/components/layouts/shop-plan-panel/shop-plan-panel.types';

// The shopping list's "Where to buy", shared by the store tabs at the top of
// the list and the trip under it: where (the visitor's location by default,
// else a town), the plan for the lines still to buy, the tabs (the cheapest
// single store, every other chain's store, the cheapest mix when it saves
// real money) and the picked tab's trip, route and stops. Nothing is asked
// for (location included) until `enabled`: there's something to buy.
export const useShopPlan = (items: { id: string; qty: number }[], enabled: boolean) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');

  const hasStarted = useRef(false);
  const [town, setTown] = useState<string | undefined>();
  const [location, setLocation] = useState<TShopLocation>({ status: 'idle' });
  const [maxKm, setMaxKm] = useState<TShopMaxKm>(SHOP_MAX_KM_DEFAULT);
  // the picked tab: another chain's store, or MIX_TAB; null is the cheapest store
  const [tabId, setTabId] = useState<string | null>(null);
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
  const cheapest = result?.plans[0]?.stores[0];
  // the cheapest split over 2-3 stores, when it saves real money against the cheapest store
  const saving = result?.plans[0] ? savingSplit(result.plans, result.plans[0]) : undefined;
  const others = (result?.others ?? []).filter((s) => s.offers.length > 0 && s.chain.id !== cheapest?.chain.id);
  const viewed = tabId && tabId !== MIX_TAB ? others.find((s) => s.storeId === tabId) : undefined;
  const isMix = tabId === MIX_TAB && saving !== undefined;
  // the API plan behind the stops (Closest toggles, cards' plan store)
  const plan: IShopPlan | undefined = isMix ? saving.plan : result?.plans[0];
  const trip = isMix
    ? withClosest(saving.plan)
    : viewed && result
      ? { ...result.plans[0], ...shareOut([viewed], products) }
      : oneTrip;
  const start = isNearby ? { lat: location.lat, lng: location.lng } : undefined;

  // the shown trip for the list: its prices and what it can't buy
  const tripSummary: IShopTripSummary | undefined = trip
    ? {
        missingIds: trip.missing.map((m) => m.goldProductId),
        prices: Object.fromEntries(trip.stores.flatMap((st) => st.items.map((i) => [i.goldProductId, i.price ?? 0]))),
        total: trip.total,
        ...(trip.stores.length === 1 ? { storeName: trip.stores[0].chain.name } : {}),
        chains: trip.stores.map((st) => ({
          storeId: st.storeId,
          name: st.chain.name,
          storeName: st.name,
          logoUrl: st.chain.logoUrl,
          logoOnDark: st.chain.logoOnDark,
          productIds: st.items.map((i) => i.goldProductId),
          subtotal: st.subtotal,
        })),
      }
    : undefined;

  // what flipping one stop's Closest toggle changes in the total
  const closestNote = (planStore: IShopPlanStore): string | undefined => {
    if (viewed || !planStore.closest || !plan || !trip) return undefined;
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
  // what the mix saves against buying everything at the cheapest store
  const savedNote =
    isMix && cheapest ? tl('savedVsOne', { amount: formatDenars(saving.saved, locale), store: cheapest.chain.name }) : undefined;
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
    viewed ? shown : (plan?.stores.find((s) => s.chain.id === shown.chain.id) ?? shown);
  const productCount = products.length;
  const covered = trip ? productCount - trip.missing.length : 0;

  const logoOf = (store: IShopPlanStore) => ({ url: store.chain.logoUrl, onDark: store.chain.logoOnDark, name: store.chain.name });
  const whereOf = (store: IShopPlanStore) =>
    store.distanceKm !== undefined
      ? `${store.name} · ${tl('kmShort', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })}`
      : store.name;
  // the mix first when splitting saves real money, then the cheapest store,
  // then every other chain's store (most of the list first, then cheapest
  // for the same products)
  const tabs: IShopStoreTab[] =
    result && cheapest
      ? [
          ...(saving
            ? [
                {
                  id: MIX_TAB,
                  title: tl('tabMix'),
                  // the stores by name ("KAM + Ramstore"), the logos flip through them
                  subtitle: saving.plan.stores.map((s) => s.chain.name).join(' + '),
                  logos: saving.plan.stores.map(logoOf),
                  total: saving.plan.total,
                  found: productCount - saving.plan.missing.length,
                  productCount,
                  badge: { text: tl('savedVsOne', { amount: formatDenars(saving.saved, locale), store: cheapest.chain.name }), tone: 'teal' as const },
                  isMix: true,
                },
              ]
            : []),
          {
            id: cheapest.storeId,
            title: cheapest.chain.name,
            subtitle: whereOf(cheapest),
            logos: [logoOf(cheapest)],
            total: result.plans[0].total,
            found: productCount - result.plans[0].missing.length,
            productCount,
            isBest: true,
          },
          ...others
            .map((store) => ({ store, cmp: compareStore(store, cheapest, products) }))
            .sort((a, b) => b.cmp.found - a.cmp.found || a.cmp.diff - b.cmp.diff)
            .map(({ store, cmp }): IShopStoreTab => ({
              id: store.storeId,
              title: store.chain.name,
              subtitle: whereOf(store),
              logos: [logoOf(store)],
              total: shareOut([store], products).total,
              found: cmp.found,
              productCount,
              // the whole list compared: just the difference ("+120 ден");
              // part of it: for how many products ("+120 ден for 4 products")
              badge:
                cmp.shared === 0
                  ? { text: tl('otherNoneShared'), tone: 'neutral' }
                  : cmp.shared === productCount
                    ? cmp.diff > 0
                      ? { text: tl('otherMoreAll', { amount: formatDenars(cmp.diff, locale) }), tone: 'amber' }
                      : cmp.diff < 0
                        ? { text: tl('otherLessAll', { amount: formatDenars(-cmp.diff, locale) }), tone: 'teal' }
                        : { text: tl('otherSameAll'), tone: 'neutral' }
                    : cmp.diff > 0
                      ? { text: tl('otherMore', { amount: formatDenars(cmp.diff, locale), count: cmp.shared }), tone: 'amber' }
                      : cmp.diff < 0
                        ? { text: tl('otherLess', { amount: formatDenars(-cmp.diff, locale), count: cmp.shared }), tone: 'teal' }
                        : { text: tl('otherSame', { count: cmp.shared }), tone: 'neutral' },
            })),
        ]
      : [];
  const selectedTab = isMix ? MIX_TAB : (viewed?.storeId ?? cheapest?.storeId ?? '');

  // a new answer (place or list) starts from the cheapest store with no switches
  const resetView = () => {
    setTabId(null);
    setClosestChains([]);
  };

  const selectTab = (id: string) => {
    setTabId(id === cheapest?.storeId ? null : id);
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

  const toggleClosest = (chainId: string) =>
    setClosestChains((ids) => (ids.includes(chainId) ? ids.filter((x) => x !== chainId) : [...ids, chainId]));

  const pickKm = (km: TShopMaxKm) => {
    resetView();
    setMaxKm(km);
    LocalStorageService.set(SHOP_MAX_KM_STORAGE_KEY, String(km));
  };

  const pickTownInstead = () => {
    resetView();
    setLocation({ status: 'idle' });
    LocalStorageService.set(SHOP_WHERE_STORAGE_KEY, 'town');
  };

  useEffect(() => {
    // once there's something to buy: the remembered town (the fallback),
    // then the location unless the visitor chose a town over it
    if (!enabled || hasStarted.current) return;
    hasStarted.current = true;
    // remembered browser values, once
    /* eslint-disable react-hooks/set-state-in-effect */
    setTown(LocalStorageService.get(SHOP_TOWN_STORAGE_KEY));
    const savedKm = Number(LocalStorageService.get(SHOP_MAX_KM_STORAGE_KEY));
    const km = SHOP_MAX_KM_OPTIONS.find((o) => o === savedKm);
    if (km) setMaxKm(km);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (LocalStorageService.get(SHOP_WHERE_STORAGE_KEY) !== 'town') locate();
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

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

  return {
    input, result, planQuery, towns, products, productCount,
    town, location, isNearby, maxKm, start, areaLine,
    pickTown, locateMe, pickKm, pickTownInstead,
    tabs, selectedTab, selectTab,
    trip, plan, viewed, isMix, cheapest, covered, savedNote, tripSummary,
    stops, route, routeLine, offMapNote, planStoreOf, closestNote, closestChains, toggleClosest,
  };
};

export type TShopPlanState = ReturnType<typeof useShopPlan>;
