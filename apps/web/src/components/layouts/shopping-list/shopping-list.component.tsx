'use client';

import {Combine,TripSummary} from '@/components/lists/list-book/combine';
import { ListRail } from '@/components/lists/list-book/list-book';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel, Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { ArrowLeftIcon, ShareIcon, CheckIcon, ChevronDownIcon, ListBulletIcon, MapIcon, NoSymbolIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';
import { ClipboardDocumentListIcon, ShoppingCartIcon } from '@heroicons/react/24/outline';
import { Skeleton } from '@smetka/ui';

import { Link, useRouter } from '@/i18n/navigation';
import { authHref } from '@/utils/helpers/return-to.helpers';
import { SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { estimatePrices } from '@/api/services/shop/list-prices';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { FlipLogos } from '@/components/indicators/flip-logos/flip-logos.component';
import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ListStatus } from '@/components/indicators/list-status/list-status.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { ShopPlanHeader } from '@/components/layouts/shop-plan-header/shop-plan-header.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';
import { SHOPPING_LIST_WHERE_HASH } from './shopping-list.constants';
import { ShoppingListTabEnum } from './shopping-list.types';
import type { IShoppingListProps } from './shopping-list.types';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { WeeklySavingsCard } from '@/components/cards/weekly-savings-card/weekly-savings-card.component';

// The shopping list (/list): what's on it, by department in accordions,
// with the price at the store picked in "Where to buy" (today's lowest
// before a plan) and how many, ticked off in the store (ticked
// lines sink within their group and grey out), then where to buy what's
// left. Two tabs: List (the lines to tick off in the store) and Where to
// buy (the store picker, the trip with its map and directions, and what the
// picked store doesn't have). Signed out it's one list kept in the browser (it
// can't be shared); signed in, one of the
// account's lists (picked on /lists, linked above the name). A section or the whole list clears in
// two taps. Signed in, each list has its own page (/list/<id>): its name as
// the title, Rename (a dialog) and Delete (red, asks first); /list goes to
// the open one.
export const ShoppingList = ({ listId }: IShoppingListProps) => {
  const labels=useTranslations('ListBook');
  const ts = useTranslations('Savings');
  const t = useTranslations('ShoppingList');
  const tp = useTranslations('ShopPrefs');
  const locale = useLocale();
  const localName = useLocalName();
  const { items, isHydrated, isSaved, isLoadFailed, retryLoad, lists, currentListId, switchList, renameList, deleteList, repeatList, clearChecked, clear, removeMany, rememberDepartments } =
    useShoppingList();
  const router = useRouter();
  const { openModal } = useModal();
  const listExists = !listId || lists.some((l) => l.id === listId);
  const current = lists.find((l) => l.id === currentListId);

  // logged out it's the one list kept in the browser (no lists page, no
  // share, rename or delete); /list/<id> is an account's list, so a logged-out
  // visitor goes to /list. Nothing renders until the session is known, so a
  // signed-in user never sees the browser's list flash first.
  const { isHydrated: isAuthHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();
  const isResolvingAuth = !isAuthHydrated || (Boolean(accessToken) && isUserLoading);
  useEffect(() => {
    if (!isResolvingAuth && !isAuthenticated && listId) router.replace('/list');
  }, [isResolvingAuth, isAuthenticated, listId, router]);

  // signed in: /list opens the current list's page; /list/<id> opens that list
  useEffect(() => {
    if (!isSaved || !currentListId) return;
    if (!listId) router.replace(`/list/${currentListId}`);
    else if (listId !== currentListId && listExists) switchList(listId);
  }, [isSaved, currentListId, listId, listExists, router, switchList]);
  const isSwitching = isSaved && !!listId && listExists && listId !== currentListId;

  const rename = () => current && openModal(ModalTypeEnum.RenameList, { name: current.name, preferences:current, onSave: renameList });
  const share = () => current && openModal(ModalTypeEnum.ShareList, { listId: current.id });
  const remove = () =>
    current &&
    openModal(ModalTypeEnum.Confirm, {
      title: t('deleteTitle'),
      text: t('deleteText', { name: current.name }),
      confirmLabel: t('deleteList'),
      cancelLabel: t('cancel'),
      isDanger: true,
      onConfirm: async () => {
        const next = await deleteList(current.id);
        router.replace(next ? `/list/${next}` : '/lists');
      },
    });
  const [isAdding, setIsAdding] = useState(false);
  // the open tab, kept in the address (#where) so a reload mid-shopping stays put
  // (the tabs only render after the session check, so the server's markup never depends on it)
  const [tab, setTab] = useState(() =>
    typeof window !== 'undefined' && window.location.hash === SHOPPING_LIST_WHERE_HASH
      ? ShoppingListTabEnum.WhereToBuy
      : ShoppingListTabEnum.Items,
  );
  const tabsRef = useRef<HTMLDivElement>(null);
  // fromButton: a link inside a tab moved us, so bring the tabs' top into view
  const pickTab = (next: ShoppingListTabEnum, fromButton = false) => {
    setTab(next);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, '', next === ShoppingListTabEnum.WhereToBuy ? SHOPPING_LIST_WHERE_HASH : `${pathname}${search}`);
    if (fromButton) tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const prices = useListProductsQuery(items.map((i) => i.id));
  // "Where to buy": the store tabs on top, the picked tab's trip beside or under the list
  const left = items.filter((i) => !i.checked);
  // planned over the whole list, ticked lines too: ticking one in the shop
  // mustn't re-plan and move the rest to other stores mid-trip
  const shop = useShopPlan(
    items.map((i) => ({ id: i.id, qty: i.qty })),
    items.length > 0 && isHydrated && !isSwitching,
    current?.preferredChainId,
    current?.budget,
  );
  // the picked tab's trip: its prices and what it can't buy
  const trip = shop.tripSummary;
  // signed-in only (logged-out visitors see the list as before)
  // what's still to buy and the trip can't get (ticked lines are in the basket already)
  const tickedIds = new Set(items.filter((i) => i.checked).map((i) => i.id));
  const missingIds = new Set(isSaved ? (trip?.missingIds ?? []).filter((id) => !tickedIds.has(id)) : []);
  const lowestOf = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );

  // each line's department, kept on the list so the groups show at once next time
  useEffect(() => {
    if (prices.data) {
      rememberDepartments(
        new Map(prices.data.items.flatMap((p) => (p.department ? [[p.goldProductId, p.department] as const] : []))),
      );
    }
  }, [prices.data, rememberDepartments]);

  // departments by name in the page's language, "Other" (none known) last;
  // in each, to buy first (in the order added), ticked ones after
  // a split trip: one section per stop (its logo, store and subtotal), what
  // no stop has last; in each, to buy first, by department, ticked after
  const isSplit = Boolean(trip && trip.chains.length > 1);
  const storeGroups = useMemo(() => {
    if (!trip || trip.chains.length < 2) return [];
    const stopOf = new Map(trip.chains.flatMap((c) => c.productIds.map((id) => [id, c.storeId] as const)));
    const deptName = (item: (typeof items)[number]) =>
      item.department
        ? localName({ mk: item.department.name, en: item.department.nameEn, sq: item.department.nameSq })
        : t('otherGroup');
    const order = (list: typeof items) =>
      [...list].sort(
        (a, b) => Number(a.checked) - Number(b.checked) || deptName(a).localeCompare(deptName(b), locale) || a.addedAt - b.addedAt,
      );
    const sections = trip.chains.map((c) => ({
      key: c.storeId,
      name: c.name,
      storeName: c.storeName,
      chain: c,
      subtotal: c.subtotal,
      items: order(items.filter((i) => stopOf.get(i.id) === c.storeId)),
    }));
    const elsewhere = order(items.filter((i) => !stopOf.has(i.id)));
    return [
      ...sections.filter((s) => s.items.length > 0),
      ...(elsewhere.length ? [{ key: 'elsewhere', name: t('notAtStops'), storeName: undefined, chain: undefined, subtotal: undefined, items: elsewhere }] : []),
    ];
  }, [trip, items, localName, locale, t]);
  const groups = useMemo(() => {
    const byKey = new Map<string, { key: string; name: string; items: typeof items }>();
    for (const item of items) {
      const key = item.department?.id ?? 'other';
      const name = item.department
        ? localName({ mk: item.department.name, en: item.department.nameEn, sq: item.department.nameSq })
        : t('otherGroup');
      const group = byKey.get(key) ?? { key, name, items: [] };
      group.items.push(item);
      byKey.set(key, group);
    }
    for (const group of byKey.values()) {
      group.items.sort((a, b) => Number(a.checked) - Number(b.checked) || a.addedAt - b.addedAt);
    }
    return [...byKey.values()].sort(
      (a, b) => Number(a.key === 'other') - Number(b.key === 'other') || a.name.localeCompare(b.name, locale),
    );
  }, [items, localName, locale, t]);
  const checkedCount = items.length - left.length;
  // with a trip, a line shows its price at the trip's store (the lowest anywhere otherwise)
  const priceOf = (id: string) => (trip && id in trip.prices ? trip.prices[id] : lowestOf.get(id));
  const isAtStore = (id: string) => Boolean(trip && id in trip.prices);
  // the trip's total, or every line at its lowest price
  const lowestEstimate = estimatePrices(items, lowestOf);
  const priced = trip ? items.filter(item => typeof trip.prices[item.id] === 'number').length : lowestEstimate.priced;
  const estimate = trip ? trip.total : lowestEstimate.subtotal;
  // ticked lines at the trip's prices, against the list's budget while shopping
  const inBasket = trip
    ? items.filter((i) => i.checked).reduce((sum, i) => sum + (trip.prices[i.id] ?? 0) * i.qty, 0)
    : 0;

  if (isResolvingAuth || (!isAuthenticated && listId)) {
    return (
      <section className="mx-auto w-full max-w-4xl px-4 pt-4 pb-16 sm:px-6">
        <Skeleton className="h-96 rounded-card" />
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-4xl px-4 pt-4 pb-16 sm:px-6 sm:pt-6">
      {/* one compact row: back to every list, the name, then Share / Rename / Delete */}
      <div className="flex items-center gap-1">
        {isSaved ? (
          <Link
            href="/lists"
            aria-label={t('myLists')}
            title={t('myLists')}
            className="-ml-1.5 shrink-0 rounded-control p-1.5 text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
          >
            <ArrowLeftIcon aria-hidden className="size-5" />
          </Link>
        ) : null}
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight sm:text-2xl">
          {isSaved && listId ? (current && !isSwitching ? current.name : '\u00a0') : t('title')}
        </h1>
        {isSaved && listId && current && !isSwitching ? (
          <span className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={share}
              aria-label={t('shareList')}
              title={t('shareList')}
              className={`rounded-control p-1.5 hover:bg-background focus-visible:outline-2 focus-visible:outline-teal ${
                current.shareToken ? 'text-teal' : 'text-slate hover:text-foreground'
              }`}
            >
              <ShareIcon aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              onClick={rename}
              aria-label={t('renameList')}
              title={t('renameList')}
              className="rounded-control p-1.5 hover:bg-background focus-visible:outline-2 text-slate hover:text-foreground focus-visible:outline-teal"
            >
              <PencilSquareIcon aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              onClick={remove}
              aria-label={t('deleteList')}
              title={t('deleteList')}
              className="rounded-control p-1.5 text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-danger"
            >
              <TrashIcon aria-hidden className="size-4" />
            </button>
          </span>
        ) : null}
      </div>
      {isSaved && <><ListRail/>{current?.tripSources?<TripSummary estimate={inBasket || undefined}/>:<Combine/>}</>}
      {shop.result && current?.preferredChainId && !shop.preferred && <p className="text-sm text-slate">{labels('unavailable')}</p>}
      <ListStatus />
      {!isSaved ? (
        <p className="mt-1 text-sm text-slate">
          {t('intro')}
          {/* logged out: one list on this device; an account keeps several and shares them */}
          {SIGNUP_ENABLED && !isAuthenticated ? (
            <>
              {' '}
              {t.rich('guestHint', {
                login: (chunks) => (
                  <Link href={authHref('/login', '/list')} className="font-medium text-teal hover:underline">
                    {chunks}
                  </Link>
                ),
              })}
            </>
          ) : null}
        </p>
      ) : null}
      {isLoadFailed ? <ListsLoadFailed onRetry={retryLoad} className="mt-6" /> : null}

      {isSaved && !listExists ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
          <p className="font-medium text-foreground">{t('listNotFound')}</p>
          <Link href="/lists" className="text-sm font-medium text-teal hover:underline">
            {t('backToLists')}
          </Link>
        </div>
      ) : !isHydrated || isSwitching || (isSaved && !listId) ? (
        <div className="mt-6 flex flex-col gap-2">
          <Skeleton className="h-16 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
        </div>
      ) : items.length === 0 && !isAdding ? (
        // empty: how it works, and where to start
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
          <ClipboardDocumentListIcon aria-hidden className="size-10 text-slate" />
          <p className="font-medium text-foreground">{t('emptyTitle')}</p>
          <p className="max-w-sm text-sm text-slate">{t('emptyHint')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsAdding(true)}
              className="inline-flex items-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              <PlusIcon aria-hidden className="size-4" />
              {t('addProducts')}
            </button>
            <Link
              href="/products"
              className="inline-flex items-center rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
            >
              {t('browseProducts')}
            </Link>
          </div>
        </div>
      ) : (
        <TabGroup ref={tabsRef} selectedIndex={tab} onChange={pickTab} className="mt-3">
          {/* List: what to tick off in the store; Where to buy: stores, trip, missing.
              The bar stays on screen while a long list scrolls. */}
          <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 bg-background/95 px-4 py-1.5 backdrop-blur sm:-mx-6 sm:px-6">
            <TabList className="flex w-full gap-0.5 rounded-control border border-line bg-surface p-0.5 sm:inline-flex sm:w-auto">
              <Tab className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium sm:flex-none sm:px-4 text-ink-2 transition-colors hover:text-teal focus-visible:outline-2 focus-visible:outline-teal data-selected:bg-teal data-selected:text-paper data-selected:shadow-sm">
                <ListBulletIcon aria-hidden className="size-4 shrink-0" />
                {t('tabItems')}
                <span className="rounded-chip bg-current/10 px-1.5 text-xs tabular-nums">{left.length}</span>
              </Tab>
              <Tab className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium sm:flex-none sm:px-4 text-ink-2 transition-colors hover:text-teal focus-visible:outline-2 focus-visible:outline-teal data-selected:bg-teal data-selected:text-paper data-selected:shadow-sm">
                <MapIcon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{t('whereToBuy')}</span>
                {isSaved && trip && trip.missingIds.length > 0 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-chip bg-amber-soft px-1.5 text-xs text-foreground tabular-nums">
                    <NoSymbolIcon aria-hidden className="size-3 text-amber" />
                    {trip.missingIds.length}
                    <span className="sr-only">{t('tabMissing', { count: trip.missingIds.length })}</span>
                  </span>
                ) : null}
              </Tab>
            </TabList>
            {/* where the trip starts, at the other end of the tabs */}
            {left.length > 0 ? <ShopLocationBar shop={shop} className="w-full sm:ml-auto sm:w-auto" /> : null}
          </div>
          <TabPanels className="mt-3">
            <TabPanel className="focus-visible:outline-none">
          <div className="flex flex-col gap-3">
            {checkedCount > 0 && <button type="button" onClick={repeatList} className="self-start rounded-control bg-teal-soft px-3 py-2 text-sm font-medium text-teal">{ts('repeat')}</button>}
            {isSaved && currentListId && <WeeklySavingsCard key={currentListId} listId={currentListId} items={items} />}
            {/* where you're shopping: the picked trip's store(s), its total, how far along */}
            <div className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center gap-3">
                {trip && trip.chains.length > 0 ? (
                  // a split trip's stops take turns, as on its Where to buy tab
                  <FlipLogos
                    sizeClass="size-11"
                    logos={trip.chains.map((c) => (
                      <ChainMark key={c.storeId} logoUrl={c.logoUrl} logoOnDark={c.logoOnDark} name={c.name} size="lg" />
                    ))}
                  />
                ) : (
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-teal-soft text-teal">
                    <ShoppingCartIcon aria-hidden className="size-6" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-slate">
                    {trip ? (trip.storeName ? t('estimateAt', { store: trip.storeName }) : t('estimateTrip')) : t('estimateLabel')}
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
                    {estimate > 0 ? formatDenars(estimate, locale) : '—'}
                  </p>
                  {!trip && prices.isError ? <p className="text-xs text-danger">{t('pricesUnavailable')}</p> :
                    priced < items.length && (trip || prices.isSuccess) ? (
                      <p className="text-xs text-slate">{t('partialPrices', { priced, total: items.length })}</p>
                    ) : null}
                </div>
                {left.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => pickTab(ShoppingListTabEnum.WhereToBuy, true)}
                    className="shrink-0 rounded-control border border-line px-2.5 py-1.5 text-xs font-medium text-teal hover:bg-teal-soft sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    {trip ? t('changeStore') : t('shopThisList')}
                  </button>
                ) : null}
              </div>
              {isSaved && trip?.storeName && missingIds.size > 0 ? (
                <p className="mt-3 flex items-center gap-1.5 rounded-control bg-amber-soft px-2.5 py-1.5 text-xs text-foreground">
                  <NoSymbolIcon aria-hidden className="size-3.5 shrink-0 text-amber" />
                  {t('groupMissingAt', { count: missingIds.size, store: trip.storeName })}
                </p>
              ) : null}
              <div className="mt-3 flex items-center gap-3">
                <div
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-background"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={items.length}
                  aria-valuenow={checkedCount}
                  aria-label={t('progressDone', { done: checkedCount, total: items.length })}
                >
                  <div className="h-full rounded-full bg-teal transition-[width] duration-300" style={{ width: `${(checkedCount / Math.max(items.length, 1)) * 100}%` }} />
                </div>
                <span className="shrink-0 text-xs text-slate tabular-nums">
                  {t('progressDone', { done: checkedCount, total: items.length })}
                </span>
              </div>
              {current?.budget && trip ? (
                <p className={`mt-2 text-xs tabular-nums ${inBasket > current.budget ? 'text-amber' : 'text-slate'}`}>
                  {tp('budgetBasket', { basket: formatDenars(inBasket, locale), budget: formatDenars(current.budget, locale) })}
                </p>
              ) : null}
            </div>
            {isAdding ? (
              <div className="rounded-card border border-line bg-surface p-4">
                <ShopProductSearch onDone={() => setIsAdding(false)} />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="flex w-full items-center justify-center gap-2 rounded-card border border-dashed border-teal bg-teal-soft/40 px-4 py-3 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                <PlusIcon aria-hidden className="size-5" />
                {t('addProducts')}
              </button>
            )}

            {/* a split trip: by store, each an accordion (open at first) */}
            {isSplit
              ? storeGroups.map((group) => {
                  const groupLeft = group.items.filter((i) => !i.checked).length;
                  return (
                    <Disclosure key={group.key} as="section" defaultOpen className="rounded-card border border-line bg-surface">
                      <DisclosureButton className="group flex w-full items-center gap-3 rounded-card px-3 py-3 text-left sm:px-4 hover:bg-background focus-visible:outline-2 focus-visible:outline-teal">
                        {group.chain ? (
                          <ChainMark logoUrl={group.chain.logoUrl} logoOnDark={group.chain.logoOnDark} name={group.name} size="sm" />
                        ) : (
                          <NoSymbolIcon aria-hidden className="size-5 shrink-0 text-amber" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-foreground">
                            {group.chain ? t('buyAt', { store: group.name }) : group.name}
                          </span>
                          {group.storeName && group.storeName !== group.name ? (
                            <span className="block truncate text-xs text-slate">{group.storeName}</span>
                          ) : null}
                        </span>
                        {group.subtotal !== undefined ? (
                          <span className="text-sm font-semibold whitespace-nowrap text-foreground tabular-nums">
                            {formatDenars(group.subtotal, locale)}
                          </span>
                        ) : null}
                        {groupLeft === 0 ? (
                          <CheckIcon aria-label={t('groupDone')} className="size-4 text-teal" />
                        ) : (
                          <span className="text-xs text-slate tabular-nums">
                            {groupLeft === group.items.length
                              ? group.items.length
                              : t('groupLeft', { left: String(groupLeft), total: String(group.items.length) })}
                          </span>
                        )}
                        <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180" />
                      </DisclosureButton>
                      <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
                        {group.items.map((item) => (
                          <li key={item.id}>
                            <ShoppingListLine
                              item={item}
                              price={priceOf(item.id)}
                              isStorePrice={isAtStore(item.id)}
                              isPriceLoading={prices.isLoading}
                              showUnavailable={isSaved}
                            />
                          </li>
                        ))}
                      </DisclosurePanel>
                    </Disclosure>
                  );
                })
              : null}

            {/* by department, each an accordion (open at first) */}
            {(isSplit ? [] : groups).map((group) => {
              const groupLeft = group.items.filter((i) => !i.checked).length;
              const groupMissing = group.items.filter((i) => !i.checked && missingIds.has(i.id)).length;
              return (
                <Disclosure key={group.key} as="section" defaultOpen className="rounded-card border border-line bg-surface">
                  <div className="flex items-center gap-1 pr-1">
                  <DisclosureButton className="group flex min-w-0 flex-1 items-center gap-2 rounded-card px-3 py-3 text-left sm:px-4 hover:bg-background focus-visible:outline-2 focus-visible:outline-teal">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">{group.name}</span>
                      {groupMissing > 0 ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-chip bg-amber-soft px-1.5 py-0.5 text-xs font-medium text-foreground">
                          <NoSymbolIcon aria-hidden className="size-3.5 shrink-0 text-amber" />
                          {trip?.storeName
                            ? t('groupMissingAt', { count: groupMissing, store: trip.storeName })
                            : t('groupMissing', { count: groupMissing })}
                        </span>
                      ) : null}
                    </span>
                    {groupLeft === 0 ? (
                      <CheckIcon aria-label={t('groupDone')} className="size-4 text-teal" />
                    ) : (
                      <span className="text-xs text-slate tabular-nums">
                        {groupLeft === group.items.length
                          ? group.items.length
                          : t('groupLeft', { left: String(groupLeft), total: String(group.items.length) })}
                      </span>
                    )}
                    <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180" />
                  </DisclosureButton>
                  <ConfirmButton
                    className="shrink-0 text-xs"
                    onConfirm={() => removeMany(group.items.map((i) => i.id))}
                    confirmLabel={t('clearGroupConfirm', { count: group.items.length })}
                  >
                    {t('clearGroup')}
                  </ConfirmButton>
                  </div>
                  <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <ShoppingListLine
                          item={item}
                          price={priceOf(item.id)}
                          isStorePrice={isAtStore(item.id)}
                          isPriceLoading={prices.isLoading}
                          showUnavailable={isSaved}
                          missingAt={!item.checked && missingIds.has(item.id) ? (trip?.storeName ?? '') : undefined}
                        />
                      </li>
                    ))}
                  </DisclosurePanel>
                </Disclosure>
              );
            })}

            {items.length > 0 ? (
              <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
                <span className="flex flex-wrap items-center gap-1">
                  {checkedCount > 0 ? (
                    <button
                      type="button"
                      onClick={clearChecked}
                      className="rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      {t('clearTicked', { count: checkedCount })}
                    </button>
                  ) : null}
                  <ConfirmButton onConfirm={clear} confirmLabel={t('clearAllConfirm', { count: items.length })}>
                    {t('clearAll')}
                  </ConfirmButton>
                </span>
              </div>
            ) : null}
          </div>
            </TabPanel>
            {/* remounted on each visit, so the map measures its own size */}
            <TabPanel className="focus-visible:outline-none">
              {left.length > 0 ? (
                <div className="flex flex-col gap-6">
                  {/* what's being shopped, and back to the list with everything kept */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => pickTab(ShoppingListTabEnum.Items, true)}
                      aria-label={t('backToList')}
                      className="rounded-control p-1.5 text-slate hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      <ArrowLeftIcon aria-hidden className="size-5" />
                    </button>
                    <h2 className="text-lg font-semibold tracking-tight">
                      {t('whereToBuy')}
                      <span className="font-normal text-slate">
                        {' · '}
                        {current?.tripSources && current.tripSources.length > 1
                          ? t('whereToBuyFromLists', { count: left.length, lists: String(current.tripSources.length) })
                          : t('whereToBuyCount', { count: left.length })}
                      </span>
                    </h2>
                  </div>
                  <ShopPlanHeader shop={shop} showTitle={false} showLocation={false} />
                  <ShopPlanPanel shop={shop} />
                  {/* picked a store on a phone: straight back to ticking off */}
                  <button
                    type="button"
                    onClick={() => pickTab(ShoppingListTabEnum.Items, true)}
                    className="inline-flex items-center justify-center gap-2 self-center rounded-control bg-teal px-5 py-2.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    <ListBulletIcon aria-hidden className="size-4" />
                    {t('backToList')}
                  </button>
                </div>
              ) : (
                <p className="rounded-card border border-line bg-background px-4 py-6 text-center text-sm text-slate">{t('allTicked')}</p>
              )}
            </TabPanel>
          </TabPanels>
        </TabGroup>
      )}
    </section>
  );
};
