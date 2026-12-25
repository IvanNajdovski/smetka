'use client';

import { ListRail } from '@/components/lists/list-book/list-book';
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowLeftIcon, ArrowRightIcon, ShareIcon, CheckIcon, ChevronDownIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';
import { ClipboardDocumentListIcon, ShoppingCartIcon } from '@heroicons/react/24/outline';
import { withByWeight } from '@smetka/api-client';
import { Skeleton } from '@smetka/ui';

import { Link, useRouter } from '@/i18n/navigation';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { estimatePrices } from '@/api/services/shop/list-prices';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';
import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ListStatus } from '@/components/indicators/list-status/list-status.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';
import type { IShoppingListProps } from './shopping-list.types';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { WeeklySavingsCard } from '@/components/cards/weekly-savings-card/weekly-savings-card.component';

// A signed-in user's saved list (/list/<id>; /list opens the current one):
// its name as the title with Share, Rename and Delete, "Shop now" (/shop with
// this list on its first step: where to buy and shopping live there), then
// the lines by department in accordions (or as one list), each with today's lowest price and
// − qty +, ticked lines sinking in their group, and "Add products". A section
// or the whole list clears in two taps. Logged out there are no lists: /list
// goes to /shop, and a trip's own id (it isn't a list) to /shop too.
export const ShoppingList = ({ listId }: IShoppingListProps) => {
  const ts = useTranslations('Savings');
  const t = useTranslations('ShoppingList');
  const tshop = useTranslations('Shop');
  const locale = useLocale();
  const localName = useLocalName();
  const { items: lines, isHydrated, isSaved, isLoadFailed, retryLoad, lists, trip, currentListId, switchList, renameList, deleteList, repeatList, clearChecked, clear, removeMany, rememberDepartments } =
    useShoppingList();
  const router = useRouter();
  const { openModal } = useModal();
  const { isHydrated: isAuthHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();
  const prices = useListProductsQuery(lines.map((i) => i.id));
  const items = useMemo(() => withByWeight(lines, prices.data?.items), [lines, prices.data]);

  const [isAdding, setIsAdding] = useState(false);
  const [view, setView] = useState(ProductViewModeEnum.Categories);

  const listExists = !listId || lists.some((l) => l.id === listId);
  const current = lists.find((l) => l.id === currentListId);
  const isResolvingAuth = !isAuthHydrated || (Boolean(accessToken) && isUserLoading);
  const isSwitching = isSaved && !!listId && listExists && listId !== currentListId;
  const left = items.filter((i) => !i.checked);
  const checkedCount = items.length - left.length;
  const lowestOf = useMemo(() => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])), [prices.data]);
  const { priced, subtotal: estimate } = estimatePrices(left, lowestOf);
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

  const rename = () => current && openModal(ModalTypeEnum.RenameList, { name: current.name, preferences: current, onSave: renameList });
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

  // logged out: no lists, /shop instead
  useEffect(() => {
    if (!isResolvingAuth && !isAuthenticated) router.replace('/shop');
  }, [isResolvingAuth, isAuthenticated, router]);
  // signed in: /list opens the current list's page; /list/<id> opens that
  // list; a trip's id opens /shop
  useEffect(() => {
    if (!isSaved || !currentListId) return;
    if (listId && trip?.id === listId) router.replace('/shop');
    else if (!listId) router.replace(`/list/${currentListId}`);
    else if (listId !== currentListId && listExists) switchList(listId);
  }, [isSaved, currentListId, listId, listExists, trip?.id, router, switchList]);
  // each line's department, kept on the list so the groups show at once next time
  useEffect(() => {
    if (prices.data) {
      rememberDepartments(
        new Map(prices.data.items.flatMap((p) => (p.department ? [[p.goldProductId, p.department] as const] : []))),
      );
    }
  }, [prices.data, rememberDepartments]);

  if (isResolvingAuth || !isAuthenticated) {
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
        <Link
          href="/lists"
          aria-label={t('myLists')}
          title={t('myLists')}
          className="-ml-1.5 shrink-0 rounded-control p-1.5 text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
        >
          <ArrowLeftIcon aria-hidden className="size-5" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight sm:text-2xl">
          {current && !isSwitching ? current.name : '\u00a0'}
        </h1>
        {current && !isSwitching ? (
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
              className="rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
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
      {isSaved && <ListRail />}
      <ListStatus />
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
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {/* today's lowest for what's left, how far along, and off to shop */}
          <div className="rounded-card border border-line bg-surface p-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-teal-soft text-teal">
                <ShoppingCartIcon aria-hidden className="size-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-slate">{t('estimateLabel')}</p>
                <p className="mt-0.5 text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
                  {estimate > 0 ? formatDenars(estimate, locale) : '—'}
                </p>
                {prices.isError ? (
                  <p className="text-xs text-danger">{t('pricesUnavailable')}</p>
                ) : priced < left.length && prices.isSuccess ? (
                  <p className="text-xs text-slate">{t('partialPrices', { priced, total: left.length })}</p>
                ) : null}
              </div>
              {/* archived lists aren't shopped from (Shopping leaves them out) */}
              {left.length > 0 && current && !current.archived ? (
                <Link
                  href={`/shop?list=${current.id}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-teal px-3 py-2 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {tshop('shopNow')}
                  <ArrowRightIcon aria-hidden className="size-4" />
                </Link>
              ) : null}
            </div>
            {checkedCount > 0 ? (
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
                <span className="shrink-0 text-xs text-slate tabular-nums">{t('progressDone', { done: checkedCount, total: items.length })}</span>
                <button type="button" onClick={repeatList} className="shrink-0 rounded-control px-2 py-1 text-xs font-medium text-teal hover:bg-teal-soft">
                  {ts('repeat')}
                </button>
              </div>
            ) : null}
          </div>
          {currentListId && <WeeklySavingsCard key={currentListId} listId={currentListId} items={items} />}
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

          {groups.length > 1 ? (
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                {tshop('itemsTitle', { count: items.length })}
              </h2>
              <ViewModeToggle value={view} onChange={setView} />
            </div>
          ) : null}
          {view === ProductViewModeEnum.All && groups.length > 1 ? (
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {[...items]
                .sort((a, b) => Number(a.checked) - Number(b.checked) || a.addedAt - b.addedAt)
                .map((item) => (
                  <li key={item.id}>
                    <ShoppingListLine item={item} price={lowestOf.get(item.id)} isPriceLoading={prices.isLoading} showUnavailable />
                  </li>
                ))}
            </ul>
          ) : (
          /* by department, each an accordion (open at first) */
          groups.map((group) => {
            const groupLeft = group.items.filter((i) => !i.checked).length;
            return (
              <Disclosure key={group.key} as="section" defaultOpen className="rounded-card border border-line bg-surface">
                <div className="flex items-center gap-1 pr-1">
                  <DisclosureButton className="group flex min-w-0 flex-1 items-center gap-2 rounded-card px-3 py-3 text-left hover:bg-background focus-visible:outline-2 focus-visible:outline-teal sm:px-4">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{group.name}</span>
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
                      <ShoppingListLine item={item} price={lowestOf.get(item.id)} isPriceLoading={prices.isLoading} showUnavailable />
                    </li>
                  ))}
                </DisclosurePanel>
              </Disclosure>
            );
          })
          )}

          {items.length > 0 ? (
            <div className="flex flex-wrap items-center justify-end gap-1 text-sm">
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
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
};
