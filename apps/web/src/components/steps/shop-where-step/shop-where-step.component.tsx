'use client';

import { ArrowRightIcon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';

import { BudgetNote } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.helpers';
import { ShopOnlineOptionCard } from '@/components/cards/shop-online-option-card/shop-online-option-card.component';
import { ShopActionBar } from '@/components/layouts/shop-action-bar/shop-action-bar.component';
import { ShopPlanHeader } from '@/components/layouts/shop-plan-header/shop-plan-header.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';

import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShopWhereStepProps } from './shop-where-step.types';

// /shop's second step: every option (the cheapest store, the mix, each other
// chain's store), the picked one's trip on the map with its route and stops,
// then on to the shopping step from the action bar. Where from is in the settings above.
export const ShopWhereStep = ({ shop, budget, onStart, startLabel, isStartDisabled }: IShopWhereStepProps) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  const trip = shop.tripSummary;

  return (
    <div className="flex flex-col gap-6">
      <ShopPlanHeader shop={shop} showTitle={false} showLocation={false} />
      {trip && budget ? (
        <div className="-mt-3 flex justify-end">
          <BudgetNote total={trip.total} budget={budget} unpriced={trip.missingIds.length} />
        </div>
      ) : null}
      <ShopPlanPanel shop={shop} />
      <ShopOnlineOptionCard shop={shop} />
      <ShopActionBar
        summary={trip ? `${trip.chains.map((c) => c.name).join(' + ')} · ${formatDenars(trip.total, locale)}` : '—'}
        detail={trip ? t('foundOf', { found: shop.covered, total: shop.productCount }) : undefined}
        actionLabel={startLabel}
        onAction={onStart}
        isDisabled={isStartDisabled || !trip}
        icon={<ArrowRightIcon aria-hidden className="size-4" />}
      />
    </div>
  );
};
