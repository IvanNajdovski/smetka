'use client';

import { useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { PlusIcon, ShoppingCartIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';
import { hasWeighedLines, receiptAdditions } from '@smetka/api-client';

import { Link, useRouter } from '@/i18n/navigation';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';

import type { IReceiptListButtonProps } from './receipt-list-button.types';

// "Add to list" on a receipt: its matched products go on one of the user's
// lists (each says how many it would get; what's there already stays as it
// is), or start a new list. Weighed goods don't fit a list line's whole
// quantities and are left out (receiptAdditions).
export const ReceiptListButton = ({ receipt, newListName, children }: IReceiptListButtonProps) => {
  const t = useTranslations('Receipts');
  const router = useRouter();
  const { lists, isSaved, editList, importList } = useShoppingList();
  const [added, setAdded] = useState<{ id: string; name: string; count: number }>();
  const [isBusy, setIsBusy] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  const all = receiptAdditions(receipt.lines, []);
  if (all.length === 0) return children;

  const addTo = (listId: string) => {
    const list = lists.find((l) => l.id === listId);
    if (!list) return;
    const additions = receiptAdditions(receipt.lines, list.items);
    if (additions.length === 0) return;
    setIsFailed(false);
    editList(list.id, { items: [...list.items, ...additions] });
    AnalyticsServices.track(AnalyticsEventEnum.AddToList, { from: 'receipt' });
    setAdded({ id: list.id, name: list.name, count: additions.length });
  };
  const startList = async () => {
    setIsBusy(true);
    setIsFailed(false);
    try {
      router.push(`/list/${await importList(newListName, all)}`);
    } catch {
      setIsFailed(true);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex items-center gap-2">
        <Menu as="div" className="relative">
          <MenuButton
            disabled={!isSaved || isBusy}
            className="inline-flex h-10 items-center gap-1.5 rounded-control bg-teal px-3 text-sm font-medium whitespace-nowrap text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            <ShoppingCartIcon aria-hidden className="size-4" />
            {t('addToList')}
          </MenuButton>
          <MenuItems
            anchor={{ to: 'bottom end', gap: 6, padding: 12 }}
            className="z-30 max-h-80 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
          >
            <MenuItem>
              <button
                type="button"
                onClick={() => void startList()}
                className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium text-foreground data-focus:bg-background"
              >
                <PlusIcon aria-hidden className="size-4 shrink-0 text-teal" />
                <span className="min-w-0 flex-1">{t('newListFromReceipt')}</span>
                <span className="shrink-0 text-xs font-normal text-slate tabular-nums">{t('listGets', { count: all.length })}</span>
              </button>
            </MenuItem>
            {lists
              .filter((l) => !l.archived)
              .map((list) => {
                const count = receiptAdditions(receipt.lines, list.items).length;
                return (
                  <MenuItem key={list.id} disabled={count === 0}>
                    <button
                      type="button"
                      onClick={() => addTo(list.id)}
                      className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm text-foreground data-disabled:opacity-60 data-focus:bg-background"
                    >
                      <ShoppingCartIcon aria-hidden className="size-4 shrink-0 text-slate" />
                      <span className="min-w-0 flex-1 truncate">{list.name}</span>
                      <span className="shrink-0 text-xs text-slate tabular-nums">
                        {count > 0 ? t('listGets', { count }) : t('listHasAll')}
                      </span>
                    </button>
                  </MenuItem>
                );
              })}
            {hasWeighedLines(receipt.lines) ? (
              <p className="border-t border-line px-3 py-2 text-xs text-slate">{t('weighedLeftOut')}</p>
            ) : null}
          </MenuItems>
        </Menu>
        {children}
      </div>
      <p role="status" className="text-xs text-slate empty:hidden">
        {isFailed ? (
          <span className="text-danger">{t('addToListFailed')}</span>
        ) : added ? (
          <>
            {t('addedToList', { count: added.count, list: added.name })}{' '}
            <Link href={`/list/${added.id}`} className="font-medium text-teal hover:underline">
              {t('openList')}
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
};
