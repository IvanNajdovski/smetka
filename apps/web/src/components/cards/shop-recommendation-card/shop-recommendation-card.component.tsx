'use client';

import { MapIcon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';
import { openDayNote } from '@smetka/api-client';
import { Skeleton } from '@smetka/ui';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { FlipLogos } from '@/components/indicators/flip-logos/flip-logos.component';
import { PlaceButton } from '@/components/buttons/place-button/place-button.component';
import { formatLongDay } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { BudgetNote, ClosedNote, ReasonNote } from './shop-recommendation-card.helpers';
import type { IShopRecommendationCardProps } from './shop-recommendation-card.types';

// The end of /shop's first step: the one trip we'd suggest (the preferred
// chains' best store when some are picked, else the plan's own pick), its
// total, how much of the list it has, why it's the one (`shopReason`), the
// budget, the other way to shop in one line, and "Other options"
// for the second step (Start shopping is the step's action bar).
export const ShopRecommendationCard = ({ shop, budget, onOptions }: IShopRecommendationCardProps) => {
  const t = useTranslations('Shop');
  const tl = useTranslations('YourLocation');
  const locale = useLocale();
  const trip = shop.tripSummary;

  return (
    <section aria-label={t('recommendation')} className="rounded-card border border-teal/40 bg-teal-soft/40 p-4">
      <p className="text-xs font-medium tracking-wide text-teal uppercase">{t('recommendation')}</p>
      {!shop.isNearby && !shop.town && shop.location.status !== 'locating' ? (
        // no start yet: where from, right here
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm text-ink-2">{shop.location.status === 'unavailable' ? tl(shop.location.reason) : t('needStart')}</p>
          <PlaceButton place={shop.prefs.place} onChange={(place) => shop.applyPrefs({ ...shop.prefs, place })} maxKm={shop.maxKm} onMaxKm={shop.pickKm} />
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
            {trip.chains.map((c) =>
              c.listDate ? (
                <p key={c.storeId} className="text-xs text-slate">
                  {trip.chains.length > 1 ? `${c.name}: ` : ''}
                  {t('oldList', { day: formatLongDay(c.listDate, locale) })}
                </p>
              ) : null,
            )}
            {trip.chains.map((c) => (
              <ClosedNote key={c.storeId} note={openDayNote(c.openDay, new Date())} name={trip.chains.length > 1 ? c.name : undefined} />
            ))}
            <ReasonNote reason={shop.reason} />
          </div>
          <div className="max-w-[45%] shrink-0 text-right">
            <p className="text-xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
              {formatDenars(trip.total, locale)}
            </p>
            <BudgetNote total={trip.total} budget={budget} unpriced={trip.missingIds.length} />
          </div>
        </div>
      )}
      {shop.alternativeLine ? (
        // the other way to shop, in one line: picks it and opens "Where to shop"
        <button
          type="button"
          onClick={() => {
            shop.alternativeLine?.pick();
            onOptions();
          }}
          className="mt-3 block w-full border-t border-line pt-2 text-left text-xs text-ink-2 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
        >
          {shop.alternativeLine.text} →
        </button>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onOptions}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
        >
          <MapIcon aria-hidden className="size-4" />
          {t('otherOptions')}
        </button>
      </div>
    </section>
  );
};
