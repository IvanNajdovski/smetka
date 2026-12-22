'use client';

import {listAccent} from '@smetka/api-client';
import {ListLabel} from '@/components/lists/list-book/list-book';
import { useLocale, useTranslations } from 'next-intl';
import { ShoppingBagIcon } from '@heroicons/react/24/outline';
import { ChevronRightIcon, ShoppingCartIcon, TrashIcon } from '@heroicons/react/20/solid';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { estimatePrices } from '@/api/services/shop/list-prices';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Link } from '@/i18n/navigation';

import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';

import type { IShoppingListSummaryCardProps } from './shopping-list-summary-card.types';

// one saved list on the Lists page: name and when it changed, its photos in
// a row that moves on arrows (ticked ones faded), how many are left with
// a progress bar once some are ticked, today's estimate at the lowest prices
// and Delete (red, asks first); the card opens the list
export const ShoppingListSummaryCard = ({ list, priceOf, isCurrent, pricesReady, onDuplicate, onDelete }: IShoppingListSummaryCardProps) => {
  const t = useTranslations('Account');
  const tl = useTranslations('ShoppingList');
  const ts = useTranslations('Shop');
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
        <Link
          href={`/list/${list.id}`}
          className="-m-1 rounded-control p-1 text-left focus-visible:outline-2 focus-visible:outline-teal"
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <ListLabel list={list}/>
              <h2 className="truncate text-base font-semibold text-foreground group-hover:text-teal">{list.name}</h2>
              <p className="mt-0.5 text-xs text-slate">{t('listUpdated', { date: updated })}</p>
            </div>
            {isCurrent ? (
              <span className="shrink-0 rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">{t('listOpen')}</span>
            ) : null}
            <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-slate group-hover:text-teal" />
          </div>
        </Link>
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
        {list.items.length > 0 ? (
          <Link href={`/list/${list.id}`} tabIndex={-1} className="mt-auto block">
            <div>
              <p className="flex items-baseline justify-between text-sm">
                <span className="text-ink-2">
                  {left.length === list.items.length
                    ? t('listCount', { count: list.items.length })
                    : t('listCountLeft', { left: left.length, count: list.items.length })}
                </span>
                {done > 0 ? <span className="text-xs text-slate tabular-nums">{Math.round((done / list.items.length) * 100)}%</span> : null}
              </p>
              {done > 0 ? (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-background" aria-hidden>
                  <div className="h-full rounded-full bg-teal" style={{ width: `${(done / list.items.length) * 100}%` }} />
                </div>
              ) : null}
            </div>
          </Link>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <span className="text-sm">
          {pricesReady && estimate > 0 ? (
            <>
              <span className="text-base font-semibold text-foreground tabular-nums">{formatDenars(estimate, locale)}</span>
              {priced === left.length && <span className="text-xs text-slate"> · {t('listEstimate')}</span>}
            </>
          ) : null}
          {pricesReady && priced < left.length && <span className="block text-xs text-slate">{tl('partialPrices', {priced, total:left.length})}</span>}
        </span>
        {/* archived lists aren't shopped from (Shopping leaves them out) */}
        {left.length > 0 && !list.archived ? (
          <Link
            href={`/shop?list=${list.id}`}
            className="ml-auto inline-flex items-center gap-1 rounded-control bg-teal px-2.5 py-1 text-xs font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            <ShoppingCartIcon aria-hidden className="size-3.5" />
            {ts('shopNow')}
          </Link>
        ) : null}
        <button type="button" className={`${left.length > 0 && !list.archived ? '' : 'ml-auto '}px-2 py-1 text-xs font-medium text-teal`} onClick={onDuplicate}>{tl('duplicate')}</button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-danger"
        >
          <TrashIcon aria-hidden className="size-3.5" />
          {t('listDelete')}
        </button>
      </div>
    </article>
  );
};
