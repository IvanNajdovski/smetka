'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon, HeartIcon, PlusIcon } from '@heroicons/react/20/solid';

import { useRouter } from '@/i18n/navigation';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import type { IShoppingListSwitcherProps } from './shopping-list-switcher.types';

// a signed-in user's lists: the open one's name, a menu to go to another
// (each at /list/<id>) or start a new one (empty, or from the favourites),
// which opens ready to be named
export const ShoppingListSwitcher = ({ className = '' }: IShoppingListSwitcherProps) => {
  const t = useTranslations('ShoppingList');
  const router = useRouter();
  const { openModal } = useModal();
  const { lists, currentListId, createList, renameList } = useShoppingList();
  const [isBusy, setIsBusy] = useState(false);
  const current = lists.find((l) => l.id === currentListId);
  if (!current) return null;

  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await action();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Menu as="div" className="relative min-w-0">
        <MenuButton className="inline-flex max-w-full items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal">
          <span className="min-w-0 max-w-56 truncate">{current.name}</span>
          <span className="text-xs text-slate tabular-nums">{current.count}</span>
          <ChevronUpDownIcon aria-hidden className="size-4 text-slate" />
        </MenuButton>
        <MenuItems
          anchor="bottom start"
          className="z-30 mt-1 w-64 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
        >
          {lists.map((list) => (
            <MenuItem key={list.id}>
              <button
                type="button"
                onClick={() => router.push(`/list/${list.id}`)}
                className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm data-focus:bg-background"
              >
                <CheckIcon
                  aria-hidden
                  className={`size-4 shrink-0 text-teal ${list.id === currentListId ? '' : 'invisible'}`}
                />
                <span className="min-w-0 flex-1 truncate text-foreground">{list.name}</span>
                <span className="text-xs text-slate tabular-nums">{list.count}</span>
              </button>
            </MenuItem>
          ))}
          <MenuSeparator className="my-1 h-px bg-line" />
          <p className="px-3 pt-1 pb-0.5 text-xs font-medium text-slate">{t('newList')}</p>
          {([true, false] as const).map((fromFavourites) => (
            <MenuItem key={String(fromFavourites)}>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  const name = t('newListName', { number: lists.length + 1 });
                  // opens on its own page, ready to be named
                  void run(async () => {
                    const id = await createList(name, fromFavourites);
                    router.push(`/list/${id}`);
                    openModal(ModalTypeEnum.RenameList, { name, onSave: renameList });
                  });
                }}
                className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium text-teal data-focus:bg-teal-soft disabled:opacity-50"
              >
                {fromFavourites ? (
                  <HeartIcon aria-hidden className="size-4 shrink-0" />
                ) : (
                  <PlusIcon aria-hidden className="size-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  {fromFavourites ? t('newListFavourites') : t('newListEmpty')}
                  <span className="block text-xs font-normal text-slate">
                    {fromFavourites ? t('newListFavouritesHint') : t('newListEmptyHint')}
                  </span>
                </span>
              </button>
            </MenuItem>
          ))}
        </MenuItems>
      </Menu>
    </div>
  );
};
