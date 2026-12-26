'use client';

import { Field, Label, Switch } from '@headlessui/react';
import { ArrowRightIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';
import { FormBanner, Skeleton } from '@smetka/ui';

import {
  SHOP_MAX_KM_OPTIONS,
  SHOP_OPTIONS_STORAGE_KEY,
  STORE_TAB_PANEL_ID,
} from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { ShopStoreTabs } from '@/components/navigation/shop-store-tabs/shop-store-tabs.component';

import { useShownByDefault } from '@/hooks/use-shown-by-default/use-shown-by-default.hook';

import type { IShopPlanHeaderProps } from './shop-plan-header.types';

// The top of the shopping list: "Where to buy", where (layouts/shop-location-bar,
// unless the page shows it elsewhere), every choice as a store tab with the
// answer (docs/shopping-flow.md, section 2) picked, and the one line under
// them (the split it passed over, or back to one store). "Hide options", over
// them on the right, leaves the picked one alone, and stays that way on this device. Picking one prices the list
// under it there; the trip (map, stops) follows the list
// (layouts/shop-plan-panel). On top so a phone sees the answer first.
const FIX =
  'rounded-control border border-teal px-3 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal';

export const ShopPlanHeader = ({ shop, showTitle = true, showLocation = true }: IShopPlanHeaderProps) => {
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const tp = useTranslations('ShopPrefs');
  const to = useTranslations('OpenDay');
  const { input, result, planQuery, isNearby, maxKm, trip, plan, tabs, selectedTab, anchor, alternativeLine } = shop;
  const { isShown: showOptions, toggle: toggleOptions } = useShownByDefault(SHOP_OPTIONS_STORAGE_KEY);
  const chosen = tabs.filter((tab) => tab.id === selectedTab);

  return (
    <section aria-label={tl('whereToBuy')} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {showTitle ? <h2 className="text-lg font-semibold tracking-tight">{tl('whereToBuy')}</h2> : null}
        {/* where: near the visitor (their location or pin), or a town; in the
            list it sits in the tab row instead */}
        {showLocation ? <ShopLocationBar shop={shop} /> : null}
        {plan && trip && plan.stores.length > 0 && tabs.length > chosen.length ? (
          <button
            type="button"
            aria-expanded={showOptions}
            onClick={toggleOptions}
            className="ml-auto rounded-control px-2 py-1 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
          >
            {showOptions ? tl('hideOptions') : `${tl('otherOptions')} (${tabs.length - chosen.length})`}
          </button>
        ) : null}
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
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-slate">
            {isNearby && maxKm < SHOP_MAX_KM_OPTIONS[SHOP_MAX_KM_OPTIONS.length - 1]
              ? tl('noStoresWithin', { km: String(maxKm) })
              : t('noStores')}
          </p>
          {/* the two fixes, in place; the basket stays */}
          <div className="flex flex-wrap gap-2">
            {shop.emptyFixes.widen ? (
              <button type="button" onClick={shop.emptyFixes.widen} className={FIX}>
                {tp('fixWiden')}
              </button>
            ) : null}
            {shop.emptyFixes.allMarkets ? (
              <button type="button" onClick={shop.emptyFixes.allMarkets} className={FIX}>
                {tp('fixAllMarkets')}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className={`transition-opacity ${planQuery.isFetching ? 'opacity-60' : ''}`}>
          <ShopStoreTabs
            tabs={showOptions ? tabs : chosen}
            selectedId={selectedTab}
            onSelect={shop.selectTab}
            panelId={STORE_TAB_PANEL_ID}
          />
          {/* Sundays and holidays: which stores the answer left out */}
          {result.closedStores ? (
            <p className="mt-2 text-sm text-ink-2">
              {to(
                result.closedStores.mode === 'hidden' && result.closedStores.reason === 'holiday'
                  ? 'hiddenHoliday'
                  : result.closedStores.mode,
              )}{' '}
              {result.closedStores.mode === 'allClosed' ? null : (
                <button
                  type="button"
                  onClick={() => shop.toggleClosed(result.closedStores?.mode === 'hidden')}
                  className="font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
                >
                  {to(result.closedStores.mode === 'hidden' ? 'showClosed' : 'hideClosed')}
                </button>
              )}
            </p>
          ) : null}
          {shop.budgetLine ? <p className="mt-1 text-sm text-ink-2 tabular-nums">{shop.budgetLine}</p> : null}
          {shop.distanceUnknown && shop.selectedTab === shop.primaryId ? (
            <p className="mt-1 text-xs text-slate">{tp('closestUnknown')}</p>
          ) : null}
          {alternativeLine ? (
            <button
              type="button"
              onClick={alternativeLine.pick}
              className="mt-1 flex items-center gap-1.5 text-left text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
            >
              <span>{alternativeLine.text}</span>
              <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
            </button>
          ) : null}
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
