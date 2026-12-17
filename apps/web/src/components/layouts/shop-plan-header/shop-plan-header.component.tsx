'use client';

import { Field, Label, Switch } from '@headlessui/react';
import { useTranslations } from 'next-intl';
import { FormBanner, Skeleton } from '@smetka/ui';

import { SHOP_MAX_KM_OPTIONS, STORE_TAB_PANEL_ID } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { ShopStoreTabs } from '@/components/navigation/shop-store-tabs/shop-store-tabs.component';

import type { IShopPlanHeaderProps } from './shop-plan-header.types';

// The top of the shopping list: "Where to buy", where (layouts/shop-location-bar,
// unless the page shows it elsewhere) and the store tabs. Picking a tab
// prices the list under it at that store; the trip (map, stops) follows the
// list (layouts/shop-plan-panel). On top so a phone picks the store first.
export const ShopPlanHeader = ({ shop, showTitle = true, showLocation = true }: IShopPlanHeaderProps) => {
  const ts = useTranslations('Savings');
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const { input, result, planQuery, isNearby, maxKm, trip, plan, tabs, selectedTab, anchor } = shop;

  return (
    <section aria-label={tl('whereToBuy')} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {result && <label className="flex items-center gap-2 text-sm">
          {ts('limit')}
          <select className="rounded-control border border-line bg-surface p-1" value={shop.storeLimit} onChange={e => shop.changeStoreLimit(Number(e.target.value))}>
            {[1, 2, 3].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>}
        {showTitle ? <h2 className="text-lg font-semibold tracking-tight">{tl('whereToBuy')}</h2> : null}
        {/* where: near the visitor (their location or pin), or a town; in the
            list it sits in the tab row instead */}
        {showLocation ? <ShopLocationBar shop={shop} /> : null}
      </div>

      {planQuery.isError ? <FormBanner tone="error">{t('error')}</FormBanner> : null}
      {!input ? (
        <p className="text-sm text-slate">{tl('pickPlace')}</p>
      ) : !result ? (
        <div className="flex gap-2 overflow-hidden">
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
          <Skeleton className="h-32 w-44 shrink-0 rounded-card" />
        </div>
      ) : !plan || !trip || plan.stores.length === 0 ? (
        <p className="text-sm text-slate">
          {isNearby && maxKm < SHOP_MAX_KM_OPTIONS[SHOP_MAX_KM_OPTIONS.length - 1]
            ? tl('noStoresWithin', { km: String(maxKm) })
            : t('noStores')}
        </p>
      ) : (
        <div className={`transition-opacity ${planQuery.isFetching ? 'opacity-60' : ''}`}>
          <ShopStoreTabs tabs={tabs} selectedId={selectedTab} onSelect={shop.selectTab} panelId={STORE_TAB_PANEL_ID} />
          {shop.canShopOnly && anchor ? (
            <Field className="mt-3 flex items-center gap-2 text-sm">
              <Switch
                checked={shop.showOnly}
                onChange={shop.toggleOnly}
                className="group relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-line transition-colors focus-visible:outline-2 focus-visible:outline-teal data-checked:bg-teal"
              >
                <span className="size-4 translate-x-0.5 rounded-full bg-surface shadow transition-transform group-data-checked:translate-x-[18px]" />
              </Switch>
              <Label className="cursor-pointer font-medium text-foreground">
                {tl('shopOnlyAt', { store: anchor.chain.name })}
              </Label>
            </Field>
          ) : null}
        </div>
      )}
    </section>
  );
};
