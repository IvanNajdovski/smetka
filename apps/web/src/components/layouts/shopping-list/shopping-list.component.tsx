'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowLeftIcon, ShareIcon, CheckIcon, ChevronDownIcon, NoSymbolIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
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
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';
import { ShopPlanHeader } from '@/components/layouts/shop-plan-header/shop-plan-header.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';
import type { IShoppingListProps } from './shopping-list.types';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';

// The shopping list (/list): what's on it, by department in accordions,
// with the price at the store picked in "Where to buy" (today's lowest
// before a plan) and how many, ticked off in the store (ticked
// lines sink within their group and grey out), then where to buy what's
// left. Signed out it's one list kept in the browser (it can't be shared);
// signed in, one of the account's lists (picked on /lists, linked above the
// name). A section or the whole list clears in two taps. Signed in, each list has its own page (/list/<id>): its name as
// the title, Rename (a dialog) and Delete (red, asks first); /list goes to
// the open one.
export const ShoppingList = ({ listId }: IShoppingListProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const localName = useLocalName();
  const { items, isHydrated, isSaved, isLoadFailed, retryLoad, lists, currentListId, switchList, renameList, deleteList, clearChecked, clear, removeMany, rememberDepartments } =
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

  const rename = () => current && openModal(ModalTypeEnum.RenameList, { name: current.name, onSave: renameList });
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

  const prices = useListProductsQuery(items.map((i) => i.id));
  // "Where to buy": the store tabs on top, the picked tab's trip beside or under the list
  const left = items.filter((i) => !i.checked);
  const shop = useShopPlan(
    left.map((i) => ({ id: i.id, qty: i.qty })),
    left.length > 0 && isHydrated && !isSwitching,
  );
  // the picked tab's trip: its prices and what it can't buy
  const trip = shop.tripSummary;
  // signed-in only (logged-out visitors see the list as before)
  const missingIds = new Set(isSaved ? (trip?.missingIds ?? []) : []);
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
  const estimate = trip ? trip.total : left.reduce((sum, i) => sum + (lowestOf.get(i.id) ?? 0) * i.qty, 0);

  if (isResolvingAuth || (!isAuthenticated && listId)) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <Skeleton className="h-96 rounded-card" />
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      {/* back to every list (the cards on /lists pick another), then the name with Rename and Delete beside it */}
      {isSaved ? (
        <Link
          href="/lists"
          className="-my-1 inline-flex items-center gap-1 py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('myLists')}
        </Link>
      ) : null}
      <div className="mt-1 flex items-start gap-2">
        <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight break-words sm:text-3xl">
          {isSaved && listId ? (current && !isSwitching ? current.name : '\u00a0') : t('title')}
        </h1>
        {isSaved && listId && current && !isSwitching ? (
          <span className="flex shrink-0 items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={share}
              aria-label={t('shareList')}
              title={t('shareList')}
              className={`rounded-control p-2 hover:bg-background focus-visible:outline-2 focus-visible:outline-teal ${
                current.shareToken ? 'text-teal' : 'text-slate hover:text-foreground'
              }`}
            >
              <ShareIcon aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              onClick={rename}
              aria-label={t('renameList')}
              title={t('renameList')}
              className="rounded-control p-2 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
            >
              <PencilSquareIcon aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              onClick={remove}
              aria-label={t('deleteList')}
              title={t('deleteList')}
              className="rounded-control p-2 text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-danger"
            >
              <TrashIcon aria-hidden className="size-5" />
            </button>
          </span>
        ) : null}
      </div>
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
        <>
        {left.length > 0 ? (
          <div className="mt-6">
            <ShopPlanHeader shop={shop} />
          </div>
        ) : null}
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-3">
            <div className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate">
                    {trip ? (trip.storeName ? t('estimateAt', { store: trip.storeName }) : t('estimateTrip')) : t('estimateLabel')}
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {estimate > 0 ? formatDenars(estimate, locale) : '—'}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm text-ink-2">
                  {t('leftCount', { count: left.length })}
                  {checkedCount > 0 ? (
                    <span className="block text-xs text-slate tabular-nums">
                      {t('progressDone', { done: checkedCount, total: items.length })}
                    </span>
                  ) : null}
                </p>
              </div>
              <div
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-background"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={items.length}
                aria-valuenow={checkedCount}
                aria-label={t('progressDone', { done: checkedCount, total: items.length })}
              >
                <div className="h-full rounded-full bg-teal transition-[width] duration-300" style={{ width: `${(checkedCount / Math.max(items.length, 1)) * 100}%` }} />
              </div>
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

            {/* by department, each an accordion (open at first) */}
            {groups.map((group) => {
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

          {left.length > 0 ? (
            <div className="lg:sticky lg:top-4">
              <ShopPlanPanel shop={shop} />
            </div>
          ) : items.length > 0 ? (
            <p className="rounded-card border border-line bg-background px-4 py-6 text-center text-sm text-slate">{t('allTicked')}</p>
          ) : null}
        </div>
        </>
      )}
    </section>
  );
};
