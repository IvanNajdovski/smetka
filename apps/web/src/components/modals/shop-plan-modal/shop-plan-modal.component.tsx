'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Select } from '@headlessui/react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  ChevronDownIcon,
  MapPinIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';
import { ShopPlanAreaEnum, type IShopPlan, type IShopPlanStore } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import {
  useShopListQuery,
  useShopPlanQuery,
  useShopRouteQuery,
  useShopTownsQuery,
} from '@/api/queries/watchlist/watchlist.queries';
import { formatDay } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ShopPlanMissingCard } from '@/components/cards/shop-plan-missing-card/shop-plan-missing-card.component';
import { ShopPlanStoreCard } from '@/components/cards/shop-plan-store-card/shop-plan-store-card.component';
import { ShopProductPicker } from '@/components/lists/shop-product-picker/shop-product-picker.component';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { ShopRouteMap } from '@/components/maps/shop-route-map/shop-route-map.component';
import { isPinned, routeKm, routeOrder, routeUrl } from '@/components/maps/shop-route-map/shop-route-map.helpers';

import { GEOLOCATION_OPTIONS, SHOP_TOWN_STORAGE_KEY, STORE_COUNTS } from './shop-plan-modal.constants';
import { roundCoordinate, shareOut } from './shop-plan-modal.helpers';
import type { IShopPlanModalProps, TShopLocation, TStoreCount } from './shop-plan-modal.types';

// "Shop now": first the products to buy (the saved ones, by department, all
// ticked), then where to buy them at the lowest total:
// one store, or 2-3 (one per chain); it opens on the cheapest, and each
// option says what it saves against one store. Each product goes only to a store whose own
// list has it. Stores near the user's location; without one, a town.
export const ShopPlanModal = ({ onClose }: IShopPlanModalProps) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');

  const [location, setLocation] = useState<TShopLocation>(() =>
    typeof navigator !== 'undefined' && navigator.geolocation ? { status: 'locating' } : { status: 'unavailable' },
  );
  const [town, setTown] = useState<string | undefined>(() => LocalStorageService.get(SHOP_TOWN_STORAGE_KEY) ?? undefined);
  const [isTownChosen, setIsTownChosen] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  // first pick the products, then the plan
  const [step, setStep] = useState<'select' | 'add' | 'plan'>('select');
  // Add new opened from a department's +: that department picked
  const [addDepartmentId, setAddDepartmentId] = useState<string>();
  // the user's pick; until then the cheapest option
  const [pickedCount, setPickedCount] = useState<TStoreCount>();
  // chains switched to their nearest store (the cards' Closest toggle)
  const [closestChains, setClosestChains] = useState<string[]>([]);

  const isNearby = location.status === 'found' && !isTownChosen;
  const baseInput: TShopPlanInput | undefined = isNearby
    ? { lat: location.lat, lng: location.lng }
    : town && location.status !== 'locating'
      ? { town }
      : undefined;
  const list = useShopListQuery();
  const allProducts = list.data ?? [];
  const chosenIds = allProducts.map((p) => p.goldProductId).filter((id) => !excluded.includes(id));
  // the plan for the ticked products, once past the first step
  const planInput: TShopPlanInput | undefined =
    step === 'plan' && baseInput && chosenIds.length > 0
      ? // always the exact product set, so a changed list never reuses an old plan
        { ...baseInput, productIds: chosenIds }
      : undefined;
  const planQuery = useShopPlanQuery(planInput);
  const result = planInput ? planQuery.data : undefined;
  const isLoading = planQuery.isLoading;
  const isError = planQuery.isError;
  const needsTown = !isNearby && location.status !== 'locating';
  const towns = useShopTownsQuery(needsTown);
  // the cheapest option is the widest plan's store count (the API prefers
  // fewer stores at the same total), so one store when a split saves nothing
  const bestCount = Math.min(Math.max(result?.plans[result.plans.length - 1]?.stores.length ?? 1, 1), 3) as TStoreCount;
  const storeCount = pickedCount ?? bestCount;
  const plan = result?.plans[storeCount - 1];
  const start = isNearby ? { lat: location.lat, lng: location.lng } : undefined;
  // straight-line order first; the car route (when routing answers)
  // reorders the pinned stops by drive time. The cards follow the route,
  // so the map's numbers are the cards'
  // the chosen products, for sharing them out when a stop goes to its closest store
  const chosen = allProducts.filter((p) => !excluded.includes(p.goldProductId));
  // a plan with these chains at their closest store; as it came when none
  const tripOf = (option: IShopPlan | undefined, chains: string[]) => {
    if (!option) return { stores: [], missing: [], total: 0 };
    if (!option.stores.some((s) => s.closest && chains.includes(s.chain.id))) return option;
    return shareOut(
      option.stores.map((s) => (s.closest && chains.includes(s.chain.id) ? s.closest : s)),
      chosen,
    );
  };
  const tripWith = (chains: string[]) => tripOf(plan, chains);
  const trip = tripWith(closestChains);
  const shownStores = trip.stores;
  const shownTotal = trip.total;
  // what flipping one stop's toggle would change: the total, and products moving to another stop
  const closestNote = (planStore: IShopPlanStore): string | undefined => {
    if (!planStore.closest) return undefined;
    const isOn = closestChains.includes(planStore.chain.id);
    const flipped = tripWith(isOn ? closestChains.filter((c) => c !== planStore.chain.id) : [...closestChains, planStore.chain.id]);
    const withClosest = isOn ? trip : flipped;
    const without = isOn ? flipped : trip;
    const diff = Math.round((withClosest.total - without.total) * 100) / 100;
    const parts = [
      diff > 0
        ? t('closestMore', { amount: formatDenars(diff, locale) })
        : diff < 0
          ? t('closestLess', { amount: formatDenars(-diff, locale) })
          : t('samePrice'),
    ];
    // products the closest store doesn't list: to another stop, or missing
    const atClosest = new Set(planStore.closest.offers.map((o) => o.goldProductId));
    const own = without.stores.find((s) => s.chain.id === planStore.chain.id)?.items ?? [];
    const lost = own.filter((i) => !atClosest.has(i.goldProductId));
    const moved = lost.filter((i) => !withClosest.missing.some((m) => m.goldProductId === i.goldProductId)).length;
    if (moved > 0) parts.push(t('moved', { count: moved }));
    if (lost.length - moved > 0) parts.push(t('notAvailable', { count: lost.length - moved }));
    return parts.join(' · ');
  };
  const straight = routeOrder(shownStores, start);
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
    ? t(start ? 'routeCarFromYou' : 'routeCar', {
        min: String(route.durationMin),
        km: route.distanceKm.toLocaleString(locale),
      }) + routeTo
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
  // every option with the Closest switches applied, so the buttons match the cards
  const onePlan = result?.plans[0] ? tripOf(result.plans[0], closestChains) : undefined;
  // a shown stop back to the plan's store (it carries the closest one)
  const planStoreOf = (shown: IShopPlanStore) => plan?.stores.find((s) => s.chain.id === shown.chain.id) ?? shown;
  // each button's line: one store's total, else what the split saves on it
  const optionNote = (n: TStoreCount): string | null => {
    const asSent = result?.plans[n - 1];
    if (!asSent || !onePlan || asSent.stores.length === 0) return null;
    const option = tripOf(asSent, closestChains);
    if (n === 1) return formatDenars(option.total, locale);
    const more = onePlan.missing.length - option.missing.length;
    if (more > 0) return t('moreProducts', { count: more });
    const saved = Math.round((onePlan.total - option.total) * 100) / 100;
    return option.stores.length < n || saved <= 0 ? t('noSaving') : t('saves', { amount: formatDenars(saved, locale) });
  };
  const chosenCount = allProducts.length - excluded.length;
  const covered = plan ? chosenCount - trip.missing.length : 0;
  const savedVsOne =
    plan && onePlan && plan.stores.length > 1 && onePlan.missing.length === trip.missing.length
      ? onePlan.total - shownTotal
      : 0;

  // state changes only in the callbacks (also when run from the effect)
  const requestPosition = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) =>
        setLocation({
          status: 'found',
          lat: roundCoordinate(position.coords.latitude),
          lng: roundCoordinate(position.coords.longitude),
        }),
      () => setLocation({ status: 'unavailable' }),
      GEOLOCATION_OPTIONS,
    );
  };

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setLocation({ status: 'locating' });
    requestPosition();
  };

  const pickTown = (value: string) => {
    setTown(value);
    setIsTownChosen(true);
    LocalStorageService.set(SHOP_TOWN_STORAGE_KEY, value);
  };

  const toggleProduct = (id: string) =>
    setExcluded((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const toggleGroup = (ids: string[], select: boolean) =>
    setExcluded((current) => (select ? current.filter((x) => !ids.includes(x)) : [...new Set([...current, ...ids])]));
  // a new product set starts from the cheapest option with no Closest switches
  const showPlan = () => {
    setPickedCount(undefined);
    setClosestChains([]);
    setStep('plan');
  };

  useEffect(() => {
    requestPosition();
    // once, on open
  }, []);

  const areaLine =
    result?.area === ShopPlanAreaEnum.Nearby
      ? result.town
        ? t('nearYouIn', { town: result.town, km: String(result.radiusKm) })
        : t('nearYouWithin', { km: String(result.radiusKm) })
      : result?.town
        ? t('storesIn', { town: result.town })
        : null;

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="absolute top-3 right-3 rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
          >
            <XMarkIcon aria-hidden className="size-5" />
          </button>
          <div className="sticky -top-5 z-10 -mx-5 -mt-5 border-b border-line bg-surface px-5 pt-5 pb-3 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
            <DialogTitle className="pr-8 text-lg font-semibold tracking-tight">{t('title')}</DialogTitle>
            {/* the two steps: the basket, then where to buy it */}
            <ol className="mt-3 flex items-center gap-2 text-sm">
              {(['basket', 'stores'] as const).map((key, i) => {
                const isCurrent = key === 'stores' ? step === 'plan' : step !== 'plan';
                const isDone = key === 'basket' && step === 'plan';
                return (
                  <li key={key} className="flex min-w-0 items-center gap-2">
                    {i > 0 ? <span aria-hidden className="h-px w-6 shrink-0 bg-line sm:w-10" /> : null}
                    <button
                      type="button"
                      disabled={key === 'stores' ? step === 'plan' || chosenIds.length === 0 : step !== 'plan'}
                      onClick={() => (key === 'stores' ? showPlan() : setStep('select'))}
                      aria-current={isCurrent ? 'step' : undefined}
                      className="flex min-w-0 items-center gap-2 rounded-control py-1 pr-1 text-left focus-visible:outline-2 focus-visible:outline-teal enabled:hover:text-teal disabled:cursor-default"
                    >
                      <span
                        className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                          isCurrent || isDone ? 'bg-teal text-paper' : 'border border-line text-slate'
                        }`}
                      >
                        {isDone ? <CheckIcon aria-hidden className="size-4" /> : i + 1}
                      </span>
                      <span className={`truncate ${isCurrent ? 'font-semibold text-foreground' : 'text-slate'}`}>
                        {t(key === 'basket' ? 'stepBasket' : 'stepStores')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {step === 'add' ? (
            <ShopProductSearch onDone={() => setStep('select')} initialDepartmentId={addDepartmentId} />
          ) : step === 'select' ? (
            <div className="mt-4 flex flex-col gap-4">
              <p className="text-sm text-ink-2">{t('basketHint')}</p>
              <button
                type="button"
                onClick={() => {
                  setAddDepartmentId(undefined);
                  setStep('add');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-card border border-dashed border-teal bg-teal-soft/40 px-4 py-3 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                <PlusIcon aria-hidden className="size-5" />
                {t('addProduct')}
              </button>
              {list.isError ? <FormBanner tone="error">{t('listError')}</FormBanner> : null}
              {list.isLoading ? (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-10 rounded-card" />
                  <Skeleton className="h-40 rounded-card" />
                </div>
              ) : allProducts.length === 0 ? (
                <p className="text-sm text-slate">{t('noProducts')}</p>
              ) : (
                <ShopProductPicker
                  products={allProducts}
                  excluded={excluded}
                  onToggle={toggleProduct}
                  onToggleGroup={toggleGroup}
                  onAddInDepartment={(id) => {
                    setAddDepartmentId(id);
                    setStep('add');
                  }}
                />
              )}
              {allProducts.length > 0 ? (
                <div className="sticky bottom-0 -mx-5 flex items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 sm:-mx-6 sm:px-6">
                  <span className="text-sm text-ink-2">
                    <span className="font-semibold text-foreground tabular-nums">{t('basketCount', { count: chosenIds.length })}</span>
                    {chosenIds.length < allProducts.length ? (
                      <span className="text-slate"> · {t('selectedCount', { chosen: String(chosenIds.length), total: String(allProducts.length) })}</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    onClick={showPlan}
                    disabled={chosenIds.length === 0}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('findCheapest')}
                    <ArrowRightIcon aria-hidden className="size-4" />
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
          {/* where */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            {location.status === 'locating' ? (
              <span className="text-ink-2">{t('locating')}</span>
            ) : needsTown ? (
              <>
                <label htmlFor="shop-town" className="text-ink-2">
                  {location.status === 'unavailable' ? t('noLocation') : t('yourTown')}
                </label>
                <div className="relative">
                  <Select
                    id="shop-town"
                    value={town ?? ''}
                    onChange={(e) => pickTown(e.target.value)}
                    className="appearance-none rounded-control border border-line bg-surface py-1.5 pr-8 pl-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    <option value="" disabled>
                      {t('pickTown')}
                    </option>
                    {(towns.data ?? []).map((t) => (
                      <option key={t.town} value={t.town}>
                        {t.town} ({t.stores})
                      </option>
                    ))}
                  </Select>
                  <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-2 right-2 size-4 text-slate" />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsTownChosen(false);
                    locate();
                  }}
                  className="inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft"
                >
                  <MapPinIcon aria-hidden className="size-4" />
                  {t('useLocation')}
                </button>
              </>
            ) : (
              <>
                <MapPinIcon aria-hidden className="size-4 text-teal" />
                <span className="text-ink-2">{areaLine ?? t('nearYou')}</span>
                <button
                  type="button"
                  onClick={() => setIsTownChosen(true)}
                  className="rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft"
                >
                  {t('pickTownInstead')}
                </button>
              </>
            )}
          </div>

          {/* how many stores, each with what it saves against one */}
          {result && allProducts.length > 0 ? (
            <div role="radiogroup" aria-label={t('storeCountLabel')} className="mt-4 grid grid-cols-3 gap-2">
              {STORE_COUNTS.map((n) => {
                const note = optionNote(n);
                const isOn = storeCount === n;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={isOn}
                    onClick={() => setPickedCount(n)}
                    className={`flex flex-col items-center rounded-control border px-2 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                      isOn ? 'border-teal bg-teal text-paper' : 'border-line text-ink-2 hover:border-teal hover:text-foreground'
                    }`}
                  >
                    <span className="font-medium">{t('storeCount', { count: n })}</span>
                    {note ? (
                      <span
                        className={`text-xs tabular-nums ${
                          isOn ? 'text-paper' : n > 1 && note !== t('noSaving') ? 'text-teal' : 'text-slate'
                        }`}
                      >
                        {note}
                      </span>
                    ) : null}
                    {n === bestCount && n > 1 ? (
                      <span className={`text-[11px] ${isOn ? 'text-paper' : 'text-slate'}`}>{t('cheapest')}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}


          <div className="mt-5 flex flex-col gap-4">
            {isError ? <FormBanner tone="error">{t('error')}</FormBanner> : null}
            {!baseInput && needsTown ? (
              <p className="text-sm text-slate">{t('pickTownPrompt')}</p>
            ) : isLoading || !result ? (
              location.status === 'locating' ? null : (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-16 rounded-card" />
                  <Skeleton className="h-48 rounded-card" />
                </div>
              )
            ) : allProducts.length === 0 ? (
              <p className="text-sm text-slate">{t('noProducts')}</p>
            ) : !plan || plan.stores.length === 0 ? (
              <p className="text-sm text-slate">{t('noStores')}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-2 rounded-card border border-line bg-background px-4 py-3">
                  <div>
                    <p className="text-2xl font-semibold tracking-tight">{formatDenars(shownTotal, locale)}</p>
                    <p className="text-sm text-slate">
                      {t('coverage', { covered: String(covered), total: String(chosenCount), stores: plan.stores.length })}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    {savedVsOne > 0 ? (
                      <p className="font-medium text-teal">{t('lessThanOne', { amount: formatDenars(savedVsOne, locale) })}</p>
                    ) : null}
                    {plan.stores.length < storeCount ? (
                      <p className="text-slate">{t('noMoreSaving')}</p>
                    ) : plan.stores.length === 1 && bestCount === 1 ? (
                      <p className="text-slate">{t('oneIsCheapest')}</p>
                    ) : null}
                  </div>
                </div>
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
                {/* the stores to visit, in route order: address, items, subtotal */}
                <ol className="flex flex-col gap-2" aria-label={t('storesToVisit')}>
                  {stops.map((store, i) => (
                    <li key={store.storeId}>
                      <ShopPlanStoreCard
                        store={store}
                        planStore={planStoreOf(store)}
                        closestNote={closestNote(planStoreOf(store))}
                        position={i + 1}
                        productCount={chosenCount}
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
                {trip.missing.length > 0 ? (
                  <ShopPlanMissingCard items={trip.missing} storeCount={plan.stores.length} />
                ) : null}
              </>
            )}

            {result?.day ? (
              <p className="text-xs text-slate">
                {t('pricesFrom', { day: formatDay(result.day, locale) })}
              </p>
            ) : null}
          </div>

          {/* back to the basket, and the trip's total always in sight */}
          <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-4 flex items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
            <button
              type="button"
              onClick={() => setStep('select')}
              className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <ArrowLeftIcon aria-hidden className="size-4" />
              {t('backToBasket', { count: chosenCount })}
            </button>
            {plan && plan.stores.length > 0 && !isLoading ? (
              <p className="text-right text-sm text-slate">
                {t('totalLabel')}{' '}
                <span className="text-base font-semibold tabular-nums text-foreground">{formatDenars(shownTotal, locale)}</span>
              </p>
            ) : null}
          </div>
            </>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
