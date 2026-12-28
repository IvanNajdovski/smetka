'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useLocale, useTranslations } from 'next-intl';
import { formatWeight, isWeighed, stepQty } from '@smetka/api-client';
import { LINE_QTY_MAX } from '@smetka/validation';
import { CheckIcon, MinusIcon, NoSymbolIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { UnavailableBadge } from '@/components/indicators/unavailable-badge/unavailable-badge.component';

import { WeightPicker } from '@/components/inputs/weight-picker/weight-picker.component';

import type { IShoppingListLineProps } from './shopping-list-line.types';

const STEP_BUTTON =
  'flex size-7 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-teal-soft hover:text-teal disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-teal sm:size-8';

// one line of a list or of Shopping (only there, `isTickable`: tick when it's in the basket), the photo
// opens at full size and the name links to the product, the price at the picked store (else today's lowest, "from"), − qty + (− at 1 takes it off); a ticked
// line greys out and offers only removing it; `isReadOnly` (a shared list)
// keeps only the photo, name, price and quantity
export const ShoppingListLine = ({
  item,
  price,
  isStorePrice = false,
  isPriceLoading,
  missingAt,
  showUnavailable = false,
  isReadOnly = false,
  actions,
  isTickable = false,
}: IShoppingListLineProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const localName = useLocalName();
  const list = useShoppingList();
  // /shop passes its own: the line is the trip's, not the open list's
  const { setQty, toggleChecked, remove } = actions ?? list;
  const isTicked = isTickable && item.checked;
  const name = localName({ mk: item.name, en: item.nameEn });
  // a product sold by weight counts in kilograms and its price is per kg
  const isWeight = isWeighed(item);
  const less = stepQty(item, -1);
  const isNoPrice = price === undefined && !isPriceLoading;
  const isUnavailable = isNoPrice && showUnavailable;

  return (
    <div className={`flex items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-4 ${isTicked ? 'bg-background' : ''}`}>
      {!isTickable ? null : (
      <button
        type="button"
        role="checkbox"
        aria-checked={isTicked}
        aria-label={t(isTicked ? 'untick' : 'tick', { name })}
        onClick={() => toggleChecked(item.id)}
        className={`flex size-6 shrink-0 items-center justify-center rounded-control border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
          isTicked ? 'border-teal bg-teal text-paper' : 'border-line hover:border-teal'
        }`}
      >
        {isTicked ? <CheckIcon aria-hidden className="size-4" /> : null}
      </button>
      )}
      <div className={`flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 ${isTicked ? 'opacity-50' : ''}`}>
        <ProductPhotoButton
          imageUrl={item.imageUrl}
          name={name}
          productId={price === undefined ? undefined : item.id}
          isDimmed={isUnavailable}
          className="size-10 sm:size-11"
        />
        <span className="min-w-0 flex-1">
          {price === undefined ? <span className="line-clamp-2 text-sm text-foreground">{name}</span> : (
            <Link
              href={`/products/${item.id}`}
              className={`line-clamp-2 rounded-control text-sm text-foreground hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${isTicked ? 'line-through' : ''}`}
            >
              {name}
            </Link>
          )}
          {isUnavailable ? (
            <UnavailableBadge className="mt-0.5" />
          ) : (
            <span className="block text-xs text-slate tabular-nums">
              {price !== undefined
                ? isWeight
                  ? (
                      <span className="flex flex-wrap gap-x-2">
                        <span className="whitespace-nowrap">
                          {t(isStorePrice ? 'priceAtKg' : 'priceFromKg', { amount: formatDenars(price, locale) })}
                        </span>
                        {item.qty === 1 ? null : (
                          <span className="whitespace-nowrap">
                            {t('aboutTotal', { amount: formatDenars(Math.round(price * item.qty), locale) })}
                          </span>
                        )}
                      </span>
                    )
                  : item.qty > 1
                  ? t(isStorePrice ? 'priceAtTimes' : 'priceTimes', { amount: formatDenars(price, locale), qty: item.qty })
                  : t(isStorePrice ? 'priceAt' : 'priceFrom', { amount: formatDenars(price, locale) })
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
      </div>
      <ProductActions details={item} goldProductId={item.id} name={name} />
      {isReadOnly ? (
        <span className="shrink-0 text-sm font-semibold text-ink-2 tabular-nums">{isWeight ? formatWeight(item.qty, locale) : t('qtyTimes', { qty: item.qty })}</span>
      ) : isTicked ? (
        <button
          type="button"
          onClick={() => remove(item.id)}
          aria-label={t('removeNamed', { name })}
          className="flex size-8 shrink-0 items-center justify-center rounded-control text-slate hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
        >
          <TrashIcon aria-hidden className="size-4" />
        </button>
      ) : (
        <div className="flex shrink-0 items-center rounded-control border border-line bg-surface p-0.5" role="group" aria-label={t('qtyFor', { name })}>
          <button
            type="button"
            onClick={() => (less > 0 ? setQty(item.id, less) : remove(item.id))}
            aria-label={less > 0 ? t(isWeight ? 'lessWeight' : 'less') : t('removeNamed', { name })}
            className={STEP_BUTTON}
          >
            {less > 0 ? <MinusIcon aria-hidden className="size-4" /> : <TrashIcon aria-hidden className="size-4" />}
          </button>
          {isWeight ? (
            <WeightPicker qty={item.qty} name={name} onChange={(qty) => setQty(item.id, qty)} />
          ) : (
            <span aria-live="polite" className="w-5 text-center text-sm font-semibold tabular-nums sm:w-6">
              {item.qty}
            </span>
          )}
          <button
            type="button"
            onClick={() => setQty(item.id, stepQty(item, 1))}
            disabled={item.qty >= LINE_QTY_MAX}
            aria-label={t(isWeight ? 'moreWeight' : 'more')}
            className={STEP_BUTTON}
          >
            <PlusIcon aria-hidden className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
};
