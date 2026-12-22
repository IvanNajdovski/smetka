'use client';

import { CombineDialog } from '@/components/lists/list-book/combine';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { EllipsisHorizontalIcon, HeartIcon, PlusIcon, ShoppingCartIcon, Square2StackIcon } from '@heroicons/react/20/solid';
import { Skeleton } from '@smetka/ui';

import { Link, useRouter } from '@/i18n/navigation';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import { ShoppingListSummaryCard } from '@/components/cards/shopping-list-summary-card/shopping-list-summary-card.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';

import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { ListStatus } from '@/components/indicators/list-status/list-status.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';

import type { IShoppingListSummary } from '@/context/shopping-list/ShoppingList.context.types';

// /lists: every saved shopping list as a card (photos, name, count, today's
// estimate); a card opens it on /list to add, remove and shop (the list page
// also has a switcher); a new list starts
// empty or from the favourites, named first
// trips aren't lists: /shop shows the one under way (`trip`), never here
const filters = ['active', 'pinned', 'archived', 'all'] as const;
const matches = (l: IShoppingListSummary, key: string) =>
  key === 'all' || (key === 'pinned' ? l.pinned && !l.archived : key === 'archived' ? l.archived : !l.archived);
export const ListsPage = () => {
  const labels = useTranslations('Organizer');
  const [filter, setFilter] = useState<(typeof filters)[number]>('active');
  const [search, setSearch] = useState('');
  const t = useTranslations('Account');
  const tl = useTranslations('ShoppingList');
  const router = useRouter();
  const { lists, currentListId, isSaved, isLoadFailed, retryLoad, createList, importList, deleteList } =
    useShoppingList();
  const { openModal } = useModal();
  const [isBusy, setIsBusy] = useState(false);

  const [isCombining, setIsCombining] = useState(false);
  const [failed, setFailed] = useState(false);
  const ids = useMemo(() => [...new Set(lists.flatMap((l) => l.items.map((i) => i.id)))], [lists]);
  const query = search.trim().toLowerCase();
  const shown = lists.filter((l) => matches(l, filter) && l.name.toLowerCase().includes(query));
  // Pinned and Archived show once a list is in them; with neither, Active and
  // All are the same lists, so there is nothing to filter
  const chips = filters
    .map((id) => ({ id, label: labels(id), count: lists.filter((l) => matches(l, id)).length }))
    .filter((chip) => chip.count > 0 || chip.id === filter);
  const hasFilters = filter !== 'active' || lists.some((l) => l.pinned || l.archived);
  const activeLists = lists.filter((l) => !l.archived);
  const prices = useListProductsQuery(ids);
  const priceOf = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );

  // a new list is named first (a suggested name, ready to type over), then opens
  const create = (fromFavourites: boolean, source?: IShoppingListSummary) =>
    openModal(ModalTypeEnum.RenameList, {
      name: source
        ? tl('copyName', { name: source.name }).slice(0, 60)
        : tl('newListName', { number: lists.length + 1 }),
      isNew: true,
      preferences: source
        ? {
            icon: source.icon,
            accent: source.accent,
            budget: source.budget,
            forKids: source.forKids,
            preferredChainId: source.preferredChainId,
          }
        : undefined,
      onSave: async (name, preferences) => {
        setIsBusy(true);
        setFailed(false);
        try {
          const id = source
            ? await importList(name, source.items, preferences)
            : await createList(name, fromFavourites, preferences);
          router.push(`/list/${id}`);
        } catch {
          setFailed(true);
        } finally {
          setIsBusy(false);
        }
      },
    });

  const newListMenu = (
    <Menu as="div" className="relative">
      <MenuButton
        disabled={isBusy || !isSaved}
        className="inline-flex items-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        <PlusIcon aria-hidden className="size-4" />
        {labels('newList')}
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-30 mt-1 w-72 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
      >
        {([true, false] as const).map((fromFavourites) => (
          <MenuItem key={String(fromFavourites)}>
            <button
              type="button"
              onClick={() => create(fromFavourites)}
              className="flex w-full items-start gap-2 rounded-control px-3 py-2 text-left text-sm data-focus:bg-background"
            >
              {fromFavourites ? (
                <HeartIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-teal" />
              ) : (
                <PlusIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-teal" />
              )}
              <span>
                <span className="block font-medium text-foreground">
                  {fromFavourites ? tl('newListFavourites') : tl('newListEmpty')}
                </span>
                <span className="block text-xs text-slate">
                  {fromFavourites ? tl('newListFavouritesHint') : tl('newListEmptyHint')}
                </span>
              </span>
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      {newListMenu}
      {/* several lists are picked on /shop's first step */}
      {isSaved && activeLists.length > 1 ? (
        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-3 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <ShoppingCartIcon aria-hidden className="size-4 text-teal" />
          {labels('shopSeveral')}
        </Link>
      ) : null}
    </div>
  );

  return (
    <AccountShell title={t('lists')} actions={actions}>
      <ListStatus />
      <ContinueShopping className="mb-4" />
      {isSaved && (
        <div className="mb-5 space-y-3">
          <div className="flex items-center gap-2">
            <SearchInput
              className="min-w-0 flex-1"
              label={labels('search')}
              placeholder={labels('search')}
              value={search}
              onChange={setSearch}
            />
            {activeLists.length > 0 ? (
              <Menu as="div" className="shrink-0">
                <MenuButton
                  aria-label={labels('choose')}
                  className="inline-flex size-10 items-center justify-center rounded-control border border-line bg-surface text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                >
                  <EllipsisHorizontalIcon aria-hidden className="size-5" />
                </MenuButton>
                <MenuItems
                  anchor="bottom end"
                  className="z-30 mt-1 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
                >
                  <MenuItem>
                    <button
                      type="button"
                      onClick={() => setIsCombining(true)}
                      className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm text-foreground data-focus:bg-background"
                    >
                      <Square2StackIcon aria-hidden className="size-4 text-slate" />
                      {labels('organize')}
                    </button>
                  </MenuItem>
                </MenuItems>
              </Menu>
            ) : null}
          </div>
          {hasFilters ? (
            <FilterChipRow
              label={t('lists')}
              options={chips}
              value={filter}
              onChange={(id) => setFilter((id as (typeof filters)[number]) ?? 'active')}
            />
          ) : null}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-danger">
          {tl('createFailed')}
        </p>
      )}
      {prices.isError && (
        <p role="alert" className="text-danger">
          {tl('pricesUnavailable')}
        </p>
      )}
      {isLoadFailed ? (
        <ListsLoadFailed onRetry={retryLoad} />
      ) : !isSaved ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 rounded-card" />
          ))}
        </div>
      ) : !lists.some((l) => matches(l, filter)) ? (
        <button type="button" className="text-sm text-teal" onClick={() => setFilter('all')}>
          {labels('all')} →
        </button>
      ) : shown.length === 0 ? (
        <p role="status" className="rounded-card border border-dashed border-line px-4 py-8 text-center text-sm text-slate">
          {labels('noMatch', { search: search.trim() })}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown
            .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
            .map((list) => (
              <li key={list.id} className="flex min-w-0">
                <ShoppingListSummaryCard
                  list={list}
                  priceOf={priceOf}
                  isCurrent={list.id === currentListId}
                  onDuplicate={() => create(false, list)}
                  pricesReady={prices.isSuccess && !prices.isPlaceholderData}
                  onDelete={() =>
                    openModal(ModalTypeEnum.Confirm, {
                      title: tl('deleteTitle'),
                      text: tl('deleteText', { name: list.name }),
                      confirmLabel: tl('deleteList'),
                      cancelLabel: tl('cancel'),
                      isDanger: true,
                      onConfirm: () => deleteList(list.id),
                    })
                  }
                />
              </li>
            ))}
        </ul>
      )}
      {isCombining && <CombineDialog close={() => setIsCombining(false)} />}
    </AccountShell>
  );
};
