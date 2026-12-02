'use client';

import { useLocale, useTranslations } from 'next-intl';

import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { compareStore } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';

import type { IShopPlanOtherStoresProps } from './shop-plan-other-stores.types';

// under the one-store answer: every other chain's store with how many of
// the list it has, how many it lacks, and what the products both stores
// have cost there against the answer (most found first, then cheapest)
export const ShopPlanOtherStores = ({ chosen, others, products }: IShopPlanOtherStoresProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const total = products.length;
  const rows = others
    .map((store) => ({ store, ...compareStore(store, chosen, products) }))
    .filter((row) => row.found > 0)
    .sort((a, b) => b.found - a.found || a.diff - b.diff);
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="other-stores" className="flex flex-col gap-2">
      <div>
        <h3 id="other-stores" className="text-sm font-semibold text-foreground">
          {t('otherStores')}
        </h3>
        <p className="text-xs text-slate">{t('otherStoresHint', { store: chosen.chain.name })}</p>
      </div>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {rows.map(({ store, found, shared, diff }) => (
          <li key={store.storeId} className="flex items-center gap-3 px-3 py-2.5">
            <span
              className={`flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-control ${logoPlateClass(store.chain.logoOnDark)}`}
            >
              {store.chain.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveThumbUrl(store.chain.logoUrl)} alt="" className="max-h-6 max-w-7 object-contain" />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{store.chain.name}</span>
              <span className="block truncate text-xs text-slate">
                {store.distanceKm !== undefined
                  ? `${store.name} · ${t('kmShort', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })}`
                  : store.name}
              </span>
            </span>
            <span className="shrink-0 text-right text-xs tabular-nums">
              <span className={`block font-medium ${found === total ? 'text-teal' : 'text-foreground'}`}>
                {found === total ? t('otherAll') : t('otherFound', { found: String(found), total: String(total) })}
              </span>
              <span className={`block ${diff > 0 ? 'text-slate' : diff < 0 ? 'text-teal' : 'text-slate'}`}>
                {shared === 0
                  ? t('otherNoneShared')
                  : diff > 0
                    ? t('otherMore', { amount: formatDenars(diff, locale), count: shared })
                    : diff < 0
                      ? t('otherLess', { amount: formatDenars(-diff, locale), count: shared })
                      : t('otherSame', { count: shared })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};
