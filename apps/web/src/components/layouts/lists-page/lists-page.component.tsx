'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { HeartIcon, PlusIcon } from '@heroicons/react/20/solid';
import { Skeleton } from '@smetka/ui';

import { useRouter } from '@/i18n/navigation';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import { ShoppingListSummaryCard } from '@/components/cards/shopping-list-summary-card/shopping-list-summary-card.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';

import { ListStatus } from '@/components/indicators/list-status/list-status.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';

import type { IShoppingListSummary } from '@/context/shopping-list/ShoppingList.context.types';

// /lists: every saved shopping list as a card (photos, name, count, today's
// estimate); a card opens it on /list to add, remove and shop (the list page
// has no switcher: you come back here for another list); a new list starts
// empty or from the favourites, named first
export const ListsPage = () => {
  const t = useTranslations('Account');
  const tl = useTranslations('ShoppingList');
  const router = useRouter();
  const { lists, currentListId, isSaved, isLoadFailed, retryLoad, createList, importList, deleteList } = useShoppingList();
  const { openModal } = useModal();
  const [isBusy, setIsBusy] = useState(false);

  const [failed, setFailed] = useState(false);
  const ids = useMemo(
    () => [...new Set(lists.flatMap((l) => l.items.map((i) => i.id)))],
    [lists],
  );
  const prices = useListProductsQuery(ids);
  const priceOf = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );

  // a new list is named first (a suggested name, ready to type over), then opens
  const create = (fromFavourites: boolean, source?: IShoppingListSummary) =>
    openModal(ModalTypeEnum.RenameList, {
      name: source ? tl('copyName', { name: source.name }).slice(0, 60) : tl('newListName', { number: lists.length + 1 }),
      isNew: true,
      onSave: async (name: string) => {
        setIsBusy(true);
        setFailed(false);
        try {
          const id = source ? await importList(name, source.items) : await createList(name, fromFavourites);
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
        {tl('newList')}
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

  return (
    <AccountShell title={t('lists')} description={t('listsIntro')} actions={newListMenu}>
      <ListStatus />
      {failed && <p role="alert" className="text-danger">{tl('createFailed')}</p>}
      {prices.isError && <p role="alert" className="text-danger">{tl('pricesUnavailable')}</p>}
      {isLoadFailed ? (
        <ListsLoadFailed onRetry={retryLoad} />
      ) : !isSaved ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 rounded-card" />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lists.map((list) => (
            <li key={list.id} className="flex">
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
    </AccountShell>
  );
};
