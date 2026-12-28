'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid';
import { offerStores } from '@smetka/api-client';
import { Skeleton } from '@smetka/ui';

import { useProductStoresQuery } from '@/api/queries/landing/landing.queries';
import { directionsUrl } from '@/utils/helpers/maps.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { groupByCity } from './store-availability.helpers';
import type { IStoreAvailabilityStoresProps } from './store-availability.types';

// the product page's availability popover body: the chain's stores that hold
// the product today, by town, each with its price and a directions link.
// Mounted only while the popover is open, so the stores load on first hover
export const StoreAvailabilityStores = ({ goldProductId, offer }: IStoreAvailabilityStoresProps) => {
  const t = useTranslations('Availability');
  const locale = useLocale();
  const { data, isLoading, isError } = useProductStoresQuery(goldProductId);
  const stores = offerStores(data, offer)?.stores ?? [];

  if (isLoading) {
    return (
      <div aria-busy="true" className="mt-2 flex flex-col gap-1.5">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-9 rounded-control" />
        ))}
      </div>
    );
  }
  if (isError) return <p className="mt-2 text-xs text-slate">{t('unavailable')}</p>;
  if (!stores.length) return null;

  return (
    <div className="mt-2 max-h-72 min-h-0 overflow-y-auto overscroll-contain border-t border-line pt-2">
      {groupByCity(stores, t('otherTown')).map(([city, list]) => (
        <div key={city} className="mt-2 first:mt-0">
          <h3 className="text-[11px] font-semibold tracking-wide text-slate uppercase">
            {city} <span className="font-normal normal-case">· {list.length}</span>
          </h3>
          <ul className="mt-0.5 divide-y divide-line">
            {list.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-1.5">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm text-ink-2">{s.name}</span>
                  <a
                    href={directionsUrl({ ...s, chainName: offer.chain.name })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    {t('directions')}
                    <ArrowTopRightOnSquareIcon aria-hidden className="size-3" />
                  </a>
                </span>
                <span className="ml-auto flex shrink-0 items-baseline gap-1.5 tabular-nums">
                  {s.regularPrice ? <span className="text-xs text-slate line-through">{formatDenars(s.regularPrice, locale)}</span> : null}
                  <span className="text-sm font-medium text-foreground">{formatDenars(s.price, locale)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
};
