'use client';

import { ArrowRightIcon, MapIcon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { FlipLogos } from '@/components/indicators/flip-logos/flip-logos.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { BudgetNote } from './shop-recommendation-card.helpers';
import type { IShopRecommendationCardProps } from './shop-recommendation-card.types';

// The end of /shop's first step: the one trip we'd suggest (the preferred
// chains' best store when some are picked, else the plan's own pick), its
// total, how much of the list it has and the budget, with "Start shopping"
// straight to the third step and "Other options" for the second.
export const ShopRecommendationCard = ({ shop, budget, onStart, onOptions, isStartDisabled, startLabel }: IShopRecommendationCardProps) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  const trip = shop.tripSummary;

  return (
    <section aria-label={t('recommendation')} className="rounded-card border border-teal/40 bg-teal-soft/40 p-4">
      <p className="text-xs font-medium tracking-wide text-teal uppercase">{t('recommendation')}</p>
      {!shop.isNearby && shop.location.status !== 'locating' ? (
        // no start yet: where from, right here
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm text-ink-2">{t('needStart')}</p>
          <ShopLocationBar shop={shop} />
        </div>
      ) : !shop.result ? (
        <Skeleton className="mt-2 h-14 rounded-card" />
      ) : !trip || trip.chains.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">{t('noRecommendation')}</p>
      ) : (
        <div className="mt-2 flex items-center gap-3">
          <FlipLogos
            sizeClass="size-11"
            logos={trip.chains.map((c) => (
              <ChainMark key={c.storeId} logoUrl={c.logoUrl} logoOnDark={c.logoOnDark} name={c.name} size="lg" />
            ))}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{trip.chains.map((c) => c.name).join(' + ')}</p>
            {trip.chains.length === 1 ? <p className="truncate text-xs text-slate">{trip.chains[0].storeName}</p> : null}
            <p className="text-xs text-slate">{t('foundOf', { found: shop.covered, total: shop.productCount })}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
              {formatDenars(trip.total, locale)}
            </p>
            <BudgetNote total={trip.total} budget={budget} />
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={isStartDisabled}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {startLabel}
          <ArrowRightIcon aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          onClick={onOptions}
          className="inline-flex items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
        >
          <MapIcon aria-hidden className="size-4" />
          {t('otherOptions')}
        </button>
      </div>
    </section>
  );
};
