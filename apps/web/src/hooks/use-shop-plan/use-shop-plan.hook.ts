'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { type IShopPlan, type IShopPlanStore } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import { useShopPlanQuery, useShopRouteQuery } from '@/api/queries/shop/shop.queries';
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
  SHOP_PIN_STORAGE_KEY,
} from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { compareTrips, shareOut, shopOptions } from '@smetka/api-client';
import { roundCoordinate } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';
import type { IShopTripSummary, TShopLocation, TShopMaxKm } from '@/components/layouts/shop-plan-panel/shop-plan-panel.types';

// The shopping list's "Where to buy", shared by the store tabs at the top of
// the list and the trip under it: where (the browser's location, or a pin the
// visitor dropped), the plan for the lines still to buy, the tabs (the cheapest
// single store, every other chain's store, the cheapest mix when it adds products or saves
// real money) and the picked tab's trip, route and stops. Nothing is asked
// for (location included) until `enabled`: there's something to buy.
export const useShopPlan = (items: { id: string; qty: number }[], enabled: boolean, preferredChainId?: string|null) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');

  const hasStarted = useRef(false);
  const [location, setLocation] = useState<TShopLocation>({ status: 'idle' });
  const [maxKm, setMaxKm] = useState<TShopMaxKm>(SHOP_MAX_KM_DEFAULT);
  // null follows the recommended trip until the shopper picks a tab.
  const [tabId, setTabId] = useState<string | null>(null);
  const [onlyStore, setOnlyStore] = useState(false);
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
        : undefined;
  const planQuery = useShopPlanQuery(input);
  const [storeLimit, setStoreLimit] = useState(3);
  const raw = input ? planQuery.data : undefined;
  const result = raw && { ...raw, plans: raw.plans.filter(p => p.maxStores <= storeLimit) };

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
  const { cheapest, others, options, primary, mix, addsProducts, mixRecommended, alternative, single } = shopOptions(result);
  for (const [id, choice] of options) {
    if (choice.stores.length > storeLimit) {
      options.set(id, { maxStores: storeLimit, ...shareOut(choice.stores.slice(0, storeLimit), products) });
    }
  }
  const preferred=[cheapest,...others].find(s=>s&&s.chain.id===preferredChainId);
  const activeTab=tabId??preferred?.storeId;
  const viewed = activeTab && activeTab !== MIX_TAB ? others.find((s) => s.storeId === activeTab) : undefined;
  // until the shopper picks: the one answer (docs/shopping-flow.md, section 2):
  // the split only when it's worth the stop and the trip (shopOptions'
  // travel rule), else one store, all of the list there
  const isDefault = tabId === null;
  const mixSelected = mix !== undefined && (tabId === MIX_TAB || (isDefault && !preferred && mixRecommended));
  const anchor = mixSelected ? primary : viewed ?? (isDefault && !preferred ? primary : cheapest);
  const option = anchor && options.get(anchor.storeId);
  const canShopOnly = mixSelected ? addsProducts : (option?.stores.length ?? 0) > 1;
  const showOnly = (isDefault ? !mixSelected : onlyStore) && canShopOnly;
  const isMix = mixSelected && !showOnly;
  const plan: IShopPlan | undefined = isMix
    ? mix.plan
    : showOnly && anchor
      ? { maxStores: 1, ...shareOut([anchor], products) }
      : option;
  const trip = withClosest(plan);
  const toggleOnly = (only: boolean) => {
    if (tabId === null && anchor) setTabId(mixSelected ? MIX_TAB : anchor.storeId);
    setOnlyStore(only);
    setClosestChains([]);
  };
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
  // what the mix saves against buying everything at the cheapest store
  const mixSavings =
    mix?.saved !== undefined && primary ? tl('savedVsOne', { amount: formatDenars(mix.saved, locale), store: primary.chain.name }) : undefined;
  const savedNote = isMix ? mixSavings : undefined;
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
    plan?.stores.find((s) => s.chain.id === shown.chain.id) ?? shown;
  const productCount = products.length;
  const covered = trip ? productCount - trip.missing.length : 0;

  const logoOf = (store: IShopPlanStore) => ({ url: store.chain.logoUrl, onDark: store.chain.logoOnDark, name: store.chain.name });
  const whereOf = (store: IShopPlanStore) =>
    store.distanceKm !== undefined
      ? `${store.name} · ${tl('kmShort', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })}`
      : store.name;
  const tabPlan = (store: IShopPlanStore) =>
    showOnly && anchor === store && plan ? plan : options.get(store.storeId)!;
  const tabDetails = (store: IShopPlanStore) => {
    const choice = tabPlan(store);
    const stops = choice.stores;
    return {
      subtitle: stops.length > 1 ? stops.map((s) => s.chain.name).join(' + ') : whereOf(store),
      logos: stops.map(logoOf),
      total: choice.total,
      found: productCount - choice.missing.length,
    };
  };
  // the mix first when available, then the cheapest store,
  // then every other chain's store (most of the list first, then cheapest
  // for the same products)
  const tabs: IShopStoreTab[] =
    result && cheapest
      ? [
          ...(mix
            ? [
                {
                  id: MIX_TAB,
                  title: tl('tabMix'),
                  // the stores by name ("KAM + Ramstore"), the logos flip through them
                  subtitle: mix.plan.stores.map((s) => s.chain.name).join(' + '),
                  logos: mix.plan.stores.map(logoOf),
                  total: mix.plan.total,
                  found: productCount - mix.plan.missing.length,
                  productCount,
                  badge: mixSavings ? { text: mixSavings, tone: 'teal' as const } : undefined,
                  isMix: true,
                },
              ]
            : []),
          {
            id: cheapest.storeId,
            title: cheapest.chain.name,
            ...tabDetails(cheapest),
            productCount,
            // never "best" for a partial basket (docs/shopping-flow.md, section 2)
            isBest: tabDetails(cheapest).found === productCount,
          },
          ...others
            .map((store) => ({ store, cmp: compareTrips(tabPlan(store), tabPlan(cheapest)) }))
            .sort((a, b) => b.cmp.found - a.cmp.found || a.cmp.diff - b.cmp.diff)
            .map(({ store, cmp }): IShopStoreTab => ({
              id: store.storeId,
              title: store.chain.name,
              ...tabDetails(store),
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
  const selectedTab = isMix ? MIX_TAB : (anchor?.storeId ?? '');

  // the one line under the answer, while the answer is the recommended one:
  // the split it passed over (or, when the split is the answer, one store)
  const km = (v: number) => Math.abs(v).toLocaleString(locale, { maximumFractionDigits: 1 });
  const travelNote = (extraKm?: number, method?: string) =>
    extraKm === undefined
      ? tl('altUnknown')
      : `${extraKm >= 0 ? tl('altFarther', { km: km(extraKm) }) : tl('altShorter', { km: km(extraKm) })}${
          method === 'straight' ? ` (${tl('altStraight')})` : ''
        }`;
  const splitStore = (p: IShopPlan) => p.stores.find((s) => s.chain.id !== primary?.chain.id)?.chain.name ?? '';
  const alternativeLine =
    isDefault && !preferred && alternative && primary
      ? {
          text: [
            alternative.kind === 'single'
              ? addsProducts && single
                ? tl('altSingleFewer', { store: primary.chain.name, found: String(productCount - single.missing.length), total: String(productCount) })
                : tl('altSingle', { store: primary.chain.name, amount: formatDenars(mix?.saved ?? 0, locale) })
              : alternative.kind === 'more'
                ? alternative.adds?.length === 1
                  ? tl('altMoreOne', {
                      store: splitStore(alternative.plan),
                      product: locale === 'en' && alternative.adds[0].nameEn ? alternative.adds[0].nameEn : alternative.adds[0].name,
                    })
                  : tl('altMore', { store: splitStore(alternative.plan), count: alternative.adds?.length ?? 0 })
                : tl('altSave', { store: splitStore(alternative.plan), amount: formatDenars(alternative.saved ?? 0, locale) }),
            travelNote(alternative.extraKm, alternative.method),
          ].join(' · '),
          pick: () => {
            if (alternative.kind === 'single') {
              setTabId(primary.storeId);
              setOnlyStore(true);
            } else {
              setTabId(MIX_TAB);
              setOnlyStore(false);
            }
            setClosestChains([]);
          },
        }
      : undefined;

  // A new location starts from the recommended trip with no switches.
  const resetView = () => {
    setOnlyStore(false);
    setTabId(null);
    setClosestChains([]);
  };

  const selectTab = (id: string) => {
    if (id !== tabId) {
      AnalyticsServices.track(AnalyticsEventEnum.PlanTab, {
        tab: id === MIX_TAB ? 'mix' : id === cheapest?.storeId ? 'cheapest' : 'other',
      });
    }
    setOnlyStore(false);
    setTabId(id);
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
          source: 'browser',
        });
      },
      () => setLocation({ status: 'unavailable' }),
      GEOLOCATION_OPTIONS,
    );
  };

  const locateMe = () => {
    LocalStorageService.delete(SHOP_PIN_STORAGE_KEY);
    locate();
  };

  // a pin placed on the map: used, and remembered, over the browser's location
  const placePin = (lat: number, lng: number) => {
    resetView();
    const at = { lat: roundCoordinate(lat), lng: roundCoordinate(lng) };
    setLocation({ status: 'found', ...at, source: 'pin' });
    LocalStorageService.set(SHOP_PIN_STORAGE_KEY, `${at.lat},${at.lng}`);
  };

  const toggleClosest = (chainId: string) =>
    setClosestChains((ids) => (ids.includes(chainId) ? ids.filter((x) => x !== chainId) : [...ids, chainId]));

  const pickKm = (km: TShopMaxKm) => {
    resetView();
    setMaxKm(km);
    LocalStorageService.set(SHOP_MAX_KM_STORAGE_KEY, String(km));
  };

  useEffect(() => {
    // once there's something to buy: the visitor's pin if they placed one,
    // else the browser's location
    if (!enabled || hasStarted.current) return;
    hasStarted.current = true;
    // remembered browser values, once
    /* eslint-disable react-hooks/set-state-in-effect */
    const savedKm = Number(LocalStorageService.get(SHOP_MAX_KM_STORAGE_KEY));
    const km = SHOP_MAX_KM_OPTIONS.find((o) => o === savedKm);
    if (km) setMaxKm(km);
    /* eslint-enable react-hooks/set-state-in-effect */
    const [lat, lng] = (LocalStorageService.get(SHOP_PIN_STORAGE_KEY) ?? '').split(',').map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) setLocation({ status: 'found', lat, lng, source: 'pin' });
    else locate();
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // counted once per answer, without products or place
  const answeredKey = result ? `${result.area}|${result.day}|${productCount}` : undefined;
  useEffect(() => {
    if (!answeredKey || !result) return;
    AnalyticsServices.track(AnalyticsEventEnum.ListPlan, { area: result.area, items: productCount });
    // once per answer
  }, [answeredKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const isPin = location.status === 'found' && location.source === 'pin';


  return {
    input, result, preferred, planQuery, products, productCount,
    storeLimit, changeStoreLimit: (limit: number) => {
      setStoreLimit(limit);
      setTabId(null);
      setClosestChains([]);
      setOnlyStore(false);
    },
    location, isNearby, maxKm, start,
    locateMe, placePin, pickKm, isPin,
    tabs, selectedTab, selectTab, canShopOnly, anchor, showOnly, toggleOnly, alternativeLine,
    trip, plan, viewed, isMix, cheapest, covered, savedNote, tripSummary,
    stops, route, routeLine, offMapNote, planStoreOf, closestNote, closestChains, toggleClosest,
  };
};

export type TShopPlanState = ReturnType<typeof useShopPlan>;
