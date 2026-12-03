'use client';

import { useLocale, useTranslations } from 'next-intl';
import { CheckIcon, MinusIcon, NoSymbolIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { SHOPPING_LIST_MAX_QTY } from '@/context/shopping-list/ShoppingList.context.constants';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { UnavailableBadge } from '@/components/indicators/unavailable-badge/unavailable-badge.component';

import type { IShoppingListLineProps } from './shopping-list-line.types';

const STEP_BUTTON =
  'flex size-7 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-teal-soft hover:text-teal disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-teal sm:size-8';

// one line of the shopping list: tick (or tap the name) when it's in the
// basket, today's lowest price, − qty + (− at 1 takes it off); a ticked
// line greys out and offers only removing it
export const ShoppingListLine = ({ item, price, isPriceLoading, missingAt, showUnavailable = false }: IShoppingListLineProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const localName = useLocalName();
  const { setQty, toggleChecked, remove } = useShoppingList();
  const name = localName({ mk: item.name, en: item.nameEn });
  const isNoPrice = price === undefined && !isPriceLoading;
  const isUnavailable = isNoPrice && showUnavailable;

  return (
    <div className={`flex items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-4 ${item.checked ? 'bg-background' : ''}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={item.checked}
        aria-label={t(item.checked ? 'untick' : 'tick', { name })}
        onClick={() => toggleChecked(item.id)}
        className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
          item.checked ? 'border-teal bg-teal text-paper' : 'border-line hover:border-teal'
        }`}
      >
        {item.checked ? <CheckIcon aria-hidden className="size-4" /> : null}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={() => toggleChecked(item.id)}
        className={`flex min-w-0 flex-1 items-center gap-2.5 text-left sm:gap-3 ${item.checked ? 'opacity-50' : ''}`}
      >
        <span className={`size-10 shrink-0 overflow-hidden rounded-control bg-photo sm:size-11 ${isUnavailable ? 'opacity-50 grayscale' : ''}`}>
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={resolveThumbUrl(item.imageUrl)} alt="" className="size-full object-contain mix-blend-multiply" />
          ) : (
            <PhotoIcon aria-hidden className="size-full p-2.5 text-slate" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 text-sm text-foreground ${item.checked ? 'line-through' : ''}`}>{name}</span>
          {isUnavailable ? (
            <UnavailableBadge className="mt-0.5" />
          ) : (
            <span className="block text-xs text-slate tabular-nums">
              {price !== undefined
                ? item.qty > 1
                  ? t('priceTimes', { amount: formatDenars(price, locale), qty: item.qty })
                  : t('priceFrom', { amount: formatDenars(price, locale) })
                : isNoPrice
                  ? t('noPriceToday')
                  : '…'}
            </span>
          )}
          {!isUnavailable && missingAt !== undefined ? (
            <span className="mt-0.5 inline-flex items-center gap-1 rounded-chip bg-amber-soft px-1.5 py-0.5 text-xs font-medium text-foreground">
              <NoSymbolIcon aria-hidden className="size-3.5 text-amber" />
              {missingAt ? t('missingAt', { store: missingAt }) : t('missingInTrip')}
            </span>
          ) : null}
        </span>
      </button>
      {item.checked ? (
        <button
          type="button"
          onClick={() => remove(item.id)}
          aria-label={t('removeNamed', { name })}
          className="flex size-8 shrink-0 items-center justify-center rounded-control text-slate hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
        >
          <TrashIcon aria-hidden className="size-4" />
        </button>
      ) : (
        <div className="flex shrink-0 items-center rounded-full border border-line bg-surface p-0.5" role="group" aria-label={t('qtyFor', { name })}>
          <button
            type="button"
            onClick={() => (item.qty > 1 ? setQty(item.id, item.qty - 1) : remove(item.id))}
            aria-label={item.qty > 1 ? t('less') : t('removeNamed', { name })}
            className={STEP_BUTTON}
          >
            {item.qty > 1 ? <MinusIcon aria-hidden className="size-4" /> : <TrashIcon aria-hidden className="size-4" />}
          </button>
          <span aria-live="polite" className="w-5 text-center text-sm font-semibold tabular-nums sm:w-6">
            {item.qty}
          </span>
          <button
            type="button"
            onClick={() => setQty(item.id, item.qty + 1)}
            disabled={item.qty >= SHOPPING_LIST_MAX_QTY}
            aria-label={t('more')}
            className={STEP_BUTTON}
          >
            <PlusIcon aria-hidden className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
};
