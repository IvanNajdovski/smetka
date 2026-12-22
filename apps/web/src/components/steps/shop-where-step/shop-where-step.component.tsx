'use client';

import { ArrowLeftIcon, ArrowRightIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { BudgetNote } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.helpers';
import { ShopPlanHeader } from '@/components/layouts/shop-plan-header/shop-plan-header.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';

import type { IShopWhereStepProps } from './shop-where-step.types';

// /shop's second step: every option (the cheapest store, the mix, each other
// chain's store), the picked one's trip on the map with its route and stops,
// then on to the shopping step. Where from is in the settings above.
export const ShopWhereStep = ({ shop, budget, onBack, onStart, startLabel, isStartDisabled }: IShopWhereStepProps) => {
  const t = useTranslations('Shop');
  const trip = shop.tripSummary;

  return (
    <div className="flex flex-col gap-6">
      <ShopPlanHeader shop={shop} showTitle={false} showLocation={false} />
      {trip && budget ? (
        <div className="-mt-3 flex justify-end">
          <BudgetNote total={trip.total} budget={budget} />
        </div>
      ) : null}
      <ShopPlanPanel shop={shop} />
      <div className="flex flex-wrap justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('backToProducts')}
        </button>
        <button
          type="button"
          onClick={onStart}
          disabled={isStartDisabled}
          className="inline-flex items-center gap-1.5 rounded-control bg-teal px-5 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {startLabel}
          <ArrowRightIcon aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
};
