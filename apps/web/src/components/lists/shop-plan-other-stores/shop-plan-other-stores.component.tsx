'use client';

import { useLocale, useTranslations } from 'next-intl';

import type { IShopPlanStore } from '@smetka/shared-types';

import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { compareStore } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';

import type { IShopPlanOtherStoresProps } from './shop-plan-other-stores.types';

// how much of the list a store has, as a bar (green when it has it all)
const FoundMeter = ({ found, total }: { found: number; total: number }) => (
  <span aria-hidden className="block h-1.5 w-16 overflow-hidden rounded-full bg-line">
    <span
      className={`block h-full rounded-full ${found === total ? 'bg-teal' : 'bg-teal/50'}`}
      style={{ width: `${total ? (found / total) * 100 : 0}%` }}
    />
  </span>
);

const Logo = ({ store }: { store: IShopPlanStore }) => (
  <span
    className={`flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-control ${logoPlateClass(store.chain.logoOnDark)}`}
  >
    {store.chain.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={resolveThumbUrl(store.chain.logoUrl)} alt="" className="max-h-6 max-w-7 object-contain" />
    ) : null}
  </span>
);

// under the answer: the answer's store on top as the yardstick, then every
// other chain's store with a meter for how much of the list it has and a
// badge for what the products both have cost there (green: less, amber:
// more); tapping one keeps that store instead
export const ShopPlanOtherStores = ({ chosen, others, products, selectedId, onSelect }: IShopPlanOtherStoresProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const total = products.length;
  const rows = others
    .map((store) => ({ store, ...compareStore(store, chosen, products) }))
    .filter((row) => row.found > 0)
    .sort((a, b) => b.found - a.found || a.diff - b.diff);
  if (rows.length === 0) return null;

  const km = (store: IShopPlanStore) =>
    store.distanceKm !== undefined
      ? `${store.name} · ${t('kmShort', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })}`
      : store.name;
  const foundLabel = (found: number) =>
    found === total ? t('otherAll') : t('otherFound', { found: String(found), total: String(total) });
  const chosenFound = chosen.offers.length;

  return (
    <section aria-labelledby="other-stores" className="flex flex-col gap-2">
      <div>
        <h3 id="other-stores" className="text-sm font-semibold text-foreground">
          {t('otherStores')}
        </h3>
        <p className="text-xs text-slate">{t('otherStoresHint', { store: chosen.chain.name })}</p>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {/* the yardstick: the answer's store, what every badge compares with */}
        <li>
          <button
            type="button"
            aria-pressed={selectedId === undefined}
            onClick={() => selectedId !== undefined && onSelect(selectedId)}
            className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal ${
              selectedId === undefined ? 'bg-teal-soft/60' : 'hover:bg-background'
            }`}
          >
            <Logo store={chosen} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium text-foreground">{chosen.chain.name}</span>
                <span className="shrink-0 rounded-full bg-teal px-1.5 py-px text-[0.65rem] font-semibold tracking-wide text-paper uppercase">
                  {t('cheapestBadge')}
                </span>
              </span>
              <span className="block truncate text-xs text-slate">{km(chosen)}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1 text-xs tabular-nums">
              <span className="font-medium text-foreground">{foundLabel(chosenFound)}</span>
              <FoundMeter found={chosenFound} total={total} />
              <span className="text-slate">{t('yardstick')}</span>
            </span>
          </button>
        </li>
        {rows.map(({ store, found, shared, diff }) => {
          const selected = store.storeId === selectedId;
          const badge =
            shared === 0
              ? { text: t('otherNoneShared'), tone: 'bg-background text-slate' }
              : diff > 0
                ? { text: t('otherMore', { amount: formatDenars(diff, locale), count: shared }), tone: 'bg-amber-soft text-foreground' }
                : diff < 0
                  ? { text: t('otherLess', { amount: formatDenars(-diff, locale), count: shared }), tone: 'bg-teal-soft text-teal' }
                  : { text: t('otherSame', { count: shared }), tone: 'bg-background text-slate' };
          return (
            <li key={store.storeId}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(store.storeId)}
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal ${
                  selected ? 'bg-teal-soft/60' : 'hover:bg-background'
                }`}
              >
                <Logo store={store} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{store.chain.name}</span>
                  <span className="block truncate text-xs text-slate">{km(store)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-xs tabular-nums">
                  <span className={`font-medium ${found === total ? 'text-teal' : 'text-foreground'}`}>{foundLabel(found)}</span>
                  <FoundMeter found={found} total={total} />
                  <span className={`rounded-full px-2 py-px ${badge.tone}`}>{badge.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
