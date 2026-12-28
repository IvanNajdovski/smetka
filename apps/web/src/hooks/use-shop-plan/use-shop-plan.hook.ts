'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ShopPreferenceEnum, type IShopPlan, type IShopPlanStore, type IShopPrefs } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import { useShopPlanQuery, useShopRouteQuery } from '@/api/queries/shop/shop.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { AnalyticsServices } from '@/utils/services/analytics.services';

import { isPinned, routeKm, routeOrder } from '@/components/maps/shop-route-map/shop-route-map.helpers';
import type { IShopStoreTab } from '@/components/navigation/shop-store-tabs/shop-store-tabs.types';
import { useShopPrefs } from '@/hooks/use-shop-prefs/use-shop-prefs.hook';
import {
  GEOLOCATION_OPTIONS,
  MIX_TAB,
  PLAN_DEBOUNCE_MS,
  SHOP_MAX_KM_DEFAULT,
} from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { atClosestStores, compareTrips, localDay, shareOut, shopOptions, shopReason } from '@smetka/api-client';
import { hasMoved, roundCoordinate } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';
import type { IShopTripSummary, TShopLocation, TShopMaxKm } from '@/components/layouts/shop-plan-panel/shop-plan-panel.types';

// The shopping list's "Where to buy", shared by the store tabs at the top of
// the list and the trip under it: where (the browser's location, or a pin the
// visitor dropped), the plan for the lines still to buy, the tabs (the cheapest
// single store, every other chain's store, the cheapest mix when it adds products or saves
// real money) and the picked tab's trip, route and stops. Nothing is asked
// for (location included) until `enabled`: there's something to buy.
// `preferred`: the shopper's chain or chains (none = no preference); the
// recommended trip is then the preferred store with most of the list, cheapest first.
export const useShopPlan = (
  items: { id: string; qty: number }[],
  enabled: boolean,
  preferredChains?: string | readonly string[] | null,
  budget?: number | null,
  /** a trip is under way: its stores mustn't change on the way to them */
  isShopping = false,
) => {
  const preferredChainIds: readonly string[] = preferredChains == null ? [] : typeof preferredChains === 'string' ? [preferredChains] : preferredChains;
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const tp = useTranslations('ShopPrefs');

  const hasStarted = useRef(false);
  // where and how: the saved prefs (asked for once, docs/shopping-flow.md
  // section 3); `locating` is only the browser's answer in flight
  const { prefs, ready: prefsReady, update: savePrefs } = useShopPrefs();
  const [locating, setLocating] = useState<'idle' | 'locating' | 'unavailable'>('idle');
  const place = prefs.place;
  const location: TShopLocation =
    locating === 'locating'
      ? { status: 'locating' }
      : place && 'lat' in place
        ? { status: 'found', lat: place.lat, lng: place.lng, source: place.label === 'gps' ? 'browser' : 'pin' }
        : locating === 'unavailable'
          ? { status: 'unavailable' }
          : { status: 'idle' };
  const town = place && 'town' in place ? place.town : undefined;
  const maxKm: TShopMaxKm = prefs.maxKm ?? SHOP_MAX_KM_DEFAULT;
  const excluded = prefs.excludedChainIds ?? [];
  const preference = prefs.preference ?? ShopPreferenceEnum.Balanced;
  // null follows the recommended trip until the shopper picks a tab.
  // A pick lasts for its day: the next day's plan has other stores open
  const [picked, setPicked] = useState<{ id: string; day: string } | null>(null);
  const tabId = picked && picked.day === localDay(new Date()) ? picked.id : null;
  const setTabId = (id: string | null) => setPicked(id === null ? null : { id, day: localDay(new Date()) });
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
  // stores closed today, asked for to plan another day; not kept
  const [includeClosed, setIncludeClosed] = useState(false);
  const exclude = {
    ...(excluded.length ? { excludeChainIds: excluded } : {}),
    ...(includeClosed ? { includeClosed } : {}),
  };
  const input: TShopPlanInput | undefined =
    sentItems.length === 0
      ? undefined
      : isNearby
        ? { lat: location.lat, lng: location.lng, maxKm, items: sentItems, ...exclude }
        : town
          ? { town, items: sentItems, ...exclude }
          : undefined;
  const planQuery = useShopPlanQuery(input);
  // open or closed as of the answer, so the trip doesn't switch stores
  // under a shopper when the clock passes closing time
  const [openedAt] = useState(() => Date.now());
  const plannedAt = new Date(Math.max(openedAt, planQuery.dataUpdatedAt));
  const [storeLimit, setStoreLimit] = useState(3);
  const raw = input ? planQuery.data : undefined;
  const result = raw && { ...raw, plans: raw.plans.filter(p => p.maxStores <= storeLimit) };

  const products = result?.products ?? [];
  // the cards' Closest toggles applied to an API plan
  const withClosest = (p: IShopPlan | undefined) => p && atClosestStores(p, products, closestChains);
  const { cheapest, others, options, primary, mix, addsProducts, mixRecommended, alternative, single, distanceUnknown, mixStore } =
    shopOptions(result, preference, plannedAt);
  for (const [id, choice] of options) {
    if (choice.stores.length > storeLimit) {
      options.set(id, { maxStores: storeLimit, ...shareOut(choice.stores.slice(0, storeLimit), products) });
    }
  }
  const preferred = [cheapest, ...others]
    .filter((s): s is IShopPlanStore => Boolean(s && preferredChainIds.includes(s.chain.id)))
    .map((store) => ({ store, choice: options.get(store.storeId) }))
    .sort(
      (a, b) =>
        (a.choice?.missing.length ?? Infinity) - (b.choice?.missing.length ?? Infinity) ||
        (a.choice?.total ?? Infinity) - (b.choice?.total ?? Infinity),
    )[0]?.store;
  const activeTab=tabId??preferred?.storeId;
  const viewed = activeTab && activeTab !== MIX_TAB ? others.find((s) => s.storeId === activeTab) : undefined;
  // until the shopper picks: the one answer (docs/shopping-flow.md, section 2):
  // the split only when it's worth the stop and the trip (shopOptions'
  // travel rule), else one store, all of the list there
  const isDefault = tabId === null;
  const mixSelected = mix !== undefined && (tabId === MIX_TAB || (isDefault && !preferred && mixRecommended));
  const anchor = mixSelected ? mixStore : viewed ?? (isDefault && !preferred ? primary : cheapest);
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
          listDate: st.listDate,
          openDay: st.openDay,
        })),
      }
    : undefined;

  // what flipping one stop's Closest toggle changes in the total
  const closestNote = (planStore: IShopPlanStore): string | undefined => {
    if (!planStore.closest || !plan || !trip) return undefined;
    const isOn = closestChains.includes(planStore.chain.id);
    const chains = isOn ? closestChains.filter((c) => c !== planStore.chain.id) : [...closestChains, planStore.chain.id];
    const flipped = atClosestStores(plan, products, chains);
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
    mix?.saved !== undefined && mixStore ? tl('savedVsOne', { amount: formatDenars(mix.saved, locale), store: mixStore.chain.name }) : undefined;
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
  // why the shown trip is the suggested one; none once the shopper picks
  const reason = isDefault ? shopReason(result, preference, preferredChainIds, plannedAt) : undefined;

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

  const toggleClosed = (isIncluded: boolean) => {
    resetView();
    setIncludeClosed(isIncluded);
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

  // saved prefs replaced whole (the sheet's Apply, a pin, a fix): the
  // answer starts again from the recommended trip
  const applyPrefs = (next: IShopPrefs) => {
    resetView();
    savePrefs(next);
  };

  // the browser's location, saved as the place (rounded, ~100 m)
  const locate = (base: IShopPrefs = prefs) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocating('unavailable');
      return;
    }
    setLocating('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating('idle');
        applyPrefs({
          ...base,
          place: { lat: roundCoordinate(position.coords.latitude), lng: roundCoordinate(position.coords.longitude), label: 'gps' },
        });
      },
      () => setLocating('unavailable'),
      GEOLOCATION_OPTIONS,
    );
  };

  const locateMe = () => locate();

  const pickTown = (name: string) => applyPrefs({ ...prefs, place: { town: name } });

  const toggleClosest = (chainId: string) =>
    setClosestChains((ids) => (ids.includes(chainId) ? ids.filter((x) => x !== chainId) : [...ids, chainId]));

  const pickKm = (km: TShopMaxKm) => applyPrefs({ ...prefs, maxKm: km });

  useEffect(() => {
    // once there's something to buy and the prefs are known: ask for the
    // browser's location only when no place is saved
    if (!enabled || !prefsReady || hasStarted.current) return;
    hasStarted.current = true;
    // the browser answers later; the 'locating' state is what it waits on
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!prefs.place) locate();
  }, [enabled, prefsReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // "near me" is where the shopper is now, not where they tapped it: read
  // again when the page opens and when they come back to it, only where the
  // browser already allows it, and never under a trip
  const latest = useRef({ prefs, applyPrefs });
  useEffect(() => {
    latest.current = { prefs, applyPrefs };
  });
  const followsBrowser = enabled && prefsReady && !isShopping && !!place && 'lat' in place && place.label === 'gps';
  useEffect(() => {
    if (!followsBrowser || !navigator.geolocation) return;
    let active = true;
    const follow = async () => {
      if (document.visibilityState !== 'visible') return;
      const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined);
      if (!active || (permission && permission.state !== 'granted')) return;
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const now = { lat: roundCoordinate(coords.latitude), lng: roundCoordinate(coords.longitude) };
          const { prefs: saved, applyPrefs: apply } = latest.current;
          // another place may have been picked while the browser was looking
          if (!active || !saved.place || !('lat' in saved.place) || saved.place.label !== 'gps') return;
          if (hasMoved(saved.place, now)) apply({ ...saved, place: { ...now, label: 'gps' } });
        },
        () => undefined,
        GEOLOCATION_OPTIONS,
      );
    };
    const onVisible = () => void follow();
    onVisible();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [followsBrowser]);

  // counted once per answer, without products or place
  const answeredKey = result ? `${result.area}|${result.day}|${productCount}` : undefined;
  useEffect(() => {
    if (!answeredKey || !result) return;
    AnalyticsServices.track(AnalyticsEventEnum.ListPlan, { area: result.area, items: productCount });
    // once per answer
  }, [answeredKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const isPin = location.status === 'found' && location.source === 'pin';

  // a budget set on the list: the shown trip's estimate against it, with how
  // much of the list is priced (a missing price makes the estimate low)
  const budgetLine =
    budget && trip
      ? [
          tp('budgetPlan', { estimate: formatDenars(trip.total, locale), budget: formatDenars(budget, locale) }),
          trip.missing.length > 0 ? tp('budgetPriced', { priced: String(covered), total: String(productCount) }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;

  // nothing matched: the two fixes, offered in place (the basket stays)
  const emptyFixes = {
    widen: isNearby && maxKm < 10 ? () => applyPrefs({ ...prefs, maxKm: 10 }) : undefined,
    allMarkets: excluded.length > 0 ? () => applyPrefs({ ...prefs, excludedChainIds: [] }) : undefined,
  };


  return {
    toggleClosed,
    input, result, preferred, planQuery, products, productCount,
    storeLimit, changeStoreLimit: (limit: number) => {
      setStoreLimit(limit);
      setTabId(null);
      setClosestChains([]);
      setOnlyStore(false);
    },
    location, isNearby, maxKm, start, town, prefs, preference, applyPrefs, pickTown, emptyFixes,
    distanceUnknown, budgetLine, primaryId: primary?.storeId,
    locateMe, pickKm, isPin,
    tabs, selectedTab, selectTab, canShopOnly, anchor, showOnly, toggleOnly, alternativeLine, reason,
    trip, plan, viewed, isMix, cheapest, covered, savedNote, tripSummary,
    stops, route, routeLine, offMapNote, planStoreOf, closestNote, closestChains, toggleClosest,
  };
};

export type TShopPlanState = ReturnType<typeof useShopPlan>;
