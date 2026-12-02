'use client';

import { useLocale, useTranslations } from 'next-intl';

import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { TRIP_STOP_SHADES } from './shop-plan-trip-bar.constants';
import type { IShopPlanTripBarProps } from './shop-plan-trip-bar.types';

// the answer card's picture of the trip: one bar for the whole list, a
// segment per store sized by how many of the products it gets (a gap for
// what no store has), and a chip per store with its count and subtotal
export const ShopPlanTripBar = ({ stores, productCount }: IShopPlanTripBarProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  if (productCount === 0) return null;
  const shade = (i: number) => TRIP_STOP_SHADES[Math.min(i, TRIP_STOP_SHADES.length - 1)];

  return (
    <div className="flex flex-col gap-2.5">
      <div
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-line"
        role="img"
        aria-label={t('tripBarLabel', {
          parts: stores.map((s) => `${s.chain.name} ${s.items.length}`).join(', '),
          total: String(productCount),
        })}
      >
        {stores.map((store, i) =>
          store.items.length > 0 ? (
            <span
              key={store.storeId}
              className={`h-full ${shade(i)}`}
              style={{ width: `${(store.items.length / productCount) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-2">
        {stores.map((store, i) => (
          <li
            key={store.storeId}
            className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-xs"
          >
            <span
              className={`flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full ${logoPlateClass(store.chain.logoOnDark)}`}
            >
              {store.chain.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveThumbUrl(store.chain.logoUrl)} alt="" className="max-h-4 max-w-5 object-contain" />
              ) : null}
            </span>
            {stores.length > 1 ? <span aria-hidden className={`size-2 shrink-0 rounded-full ${shade(i)}`} /> : null}
            <span className="font-medium text-foreground">{store.chain.name}</span>
            <span className="text-slate tabular-nums">
              {t('tripChip', { count: store.items.length, amount: formatDenars(store.subtotal, locale) })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
