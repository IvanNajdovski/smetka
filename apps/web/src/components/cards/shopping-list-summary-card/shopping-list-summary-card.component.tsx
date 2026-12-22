'use client';

import {listAccent} from '@smetka/api-client';
import { ListIcon, ListMarket } from '@/components/lists/list-book/list-book';
import { useLocale, useTranslations } from 'next-intl';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ShoppingBagIcon } from '@heroicons/react/24/outline';
import { DocumentDuplicateIcon, EllipsisHorizontalIcon, ShoppingCartIcon, TrashIcon } from '@heroicons/react/20/solid';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { estimatePrices } from '@/api/services/shop/list-prices';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Link } from '@/i18n/navigation';

import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';

import type { IShoppingListSummaryCardProps } from './shopping-list-summary-card.types';

// one saved list on the Lists page: name, how many products (left) and when
// it changed, its photos in a row that moves on arrows (ticked ones faded), a
// progress bar once some are ticked, today's estimate at the lowest prices
// and Shop now; Duplicate and Delete (asks first) are in the "..." menu; the
// card opens the list
export const ShoppingListSummaryCard = ({ list, priceOf, isCurrent, pricesReady, onDuplicate, onDelete }: IShoppingListSummaryCardProps) => {
  const t = useTranslations('Account');
  const tl = useTranslations('ShoppingList');
  const ts = useTranslations('Shop');
  const to = useTranslations('Organizer');
  const ta = useTranslations('ProductActions');
  const locale = useLocale();
  const localName = useLocalName();
  const photos = list.items.filter((i) => i.imageUrl);
  const left = list.items.filter((i) => !i.checked);
  const { priced, subtotal: estimate } = estimatePrices(left, priceOf);
  const updated = formatDay(new Date(list.updatedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Skopje' }), locale);

  const done = list.items.length - left.length;

  return (
    <article style={{borderTopColor:listAccent(list),borderTopWidth:4}}
      className={`group flex min-w-0 flex-1 flex-col overflow-hidden rounded-card border bg-surface transition-shadow hover:shadow-lg hover:shadow-ink/5 ${
        isCurrent ? 'border-teal ring-1 ring-teal/30' : 'border-line'
      }`}
    >
      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* the arrows are buttons, so the photo row sits beside the links
            (name, count), not inside one; a photo opens the list too */}
        <div className="flex items-start gap-1">
          <Link
            href={`/list/${list.id}`}
            className="-m-1 flex min-w-0 flex-1 items-start gap-2.5 rounded-control p-1 text-left focus-visible:outline-2 focus-visible:outline-teal"
          >
            <ListIcon list={list} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-base font-semibold text-foreground group-hover:text-teal">
                  {list.pinned ? (
                    <>
                      <span aria-hidden>★ </span>
                      <span className="sr-only">{to('pinned')}: </span>
                    </>
                  ) : null}
                  {list.name}
                </h2>
                {isCurrent ? (
                  <span className="shrink-0 rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">{t('listOpen')}</span>
                ) : null}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-slate">
                {list.archived ? <span>{to('archived')}</span> : null}
                {list.items.length > 0 ? (
                  <span className="text-ink-2">
                    {done === 0
                      ? t('listCount', { count: list.items.length })
                      : t('listCountLeft', { left: left.length, count: list.items.length })}
                  </span>
                ) : null}
                <span>{t('listUpdated', { date: updated })}</span>
                <ListMarket list={list} />
              </p>
            </div>
          </Link>
          <Menu as="div" className="-mt-1 -mr-2 shrink-0">
            <MenuButton
              aria-label={ta('actions', { name: list.name })}
              className="inline-flex size-10 items-center justify-center rounded-control text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
            >
              <EllipsisHorizontalIcon aria-hidden className="size-5" />
            </MenuButton>
            <MenuItems
              anchor="bottom end"
              className="z-30 w-48 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
            >
              <MenuItem>
                <button
                  type="button"
                  onClick={onDuplicate}
                  className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm text-foreground data-focus:bg-background"
                >
                  <DocumentDuplicateIcon aria-hidden className="size-4 text-slate" />
                  {tl('duplicate')}
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={onDelete}
                  className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm text-danger data-focus:bg-danger-soft"
                >
                  <TrashIcon aria-hidden className="size-4" />
                  {t('listDelete')}
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
        </div>
        {list.items.length === 0 ? (
          <Link
            href={`/list/${list.id}`}
            tabIndex={-1}
            className="flex min-h-16 flex-1 items-center justify-center gap-2 rounded-control border border-dashed border-line text-sm text-slate hover:border-teal hover:bg-teal-soft hover:text-teal"
          >
            <ShoppingBagIcon aria-hidden className="size-5" />
            {t('listEmpty')}
          </Link>
        ) : photos.length > 0 ? (
          <ScrollRow label={photos.map((i) => localName({ mk: i.name, en: i.nameEn })).join(', ')}>
            {photos.map((item) => (
              <li key={item.id} className="shrink-0">
                <Link
                  href={`/list/${list.id}`}
                  tabIndex={-1}
                  title={localName({ mk: item.name, en: item.nameEn })}
                  className={`flex size-16 items-center justify-center rounded-control border border-line bg-photo p-1.5 ${item.checked ? 'opacity-40' : ''}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={resolveThumbUrl(item.imageUrl ?? '')} alt="" className="max-h-full max-w-full object-contain" />
                </Link>
              </li>
            ))}
          </ScrollRow>
        ) : null}
        {done > 0 ? (
          <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-background" aria-hidden>
            <div className="h-full rounded-full bg-teal" style={{ width: `${(done / list.items.length) * 100}%` }} />
          </div>
        ) : null}
      </div>
      {left.length > 0 ? (
      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <span className="min-w-0 text-sm">
          {pricesReady && estimate > 0 ? (
            <>
              <span className="text-base font-semibold text-foreground tabular-nums">{formatDenars(estimate, locale)}</span>
              {priced === left.length && <span className="block text-xs text-slate">{t('listEstimate')}</span>}
            </>
          ) : null}
          {pricesReady && priced < left.length && <span className="block text-xs text-slate">{tl('partialPrices', {priced, total:left.length})}</span>}
        </span>
        {/* archived lists aren't shopped from (Shopping leaves them out) */}
        {!list.archived ? (
          <Link
            href={`/shop?list=${list.id}`}
            className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-control bg-teal px-3 py-1.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            <ShoppingCartIcon aria-hidden className="size-4" />
            {ts('shopNow')}
          </Link>
        ) : null}
      </div>
      ) : null}
    </article>
  );
};
