'use client';

import { CheckIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';

import type { ITownListProps } from './town-list.types';

// "Your location"'s town tab: the towns with stores, one click picks
export const TownList = ({ town, onPick }: ITownListProps) => {
  const t = useTranslations('YourLocation');
  const towns = useShopTownsQuery(true);

  if (towns.isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (towns.isError)
    return (
      <p role="alert" className="text-sm text-danger">
        {t('townsError')}
      </p>
    );
  if (!towns.data?.length) return <p className="text-sm text-slate">{t('townsNone')}</p>;

  return (
    <ul>
      {towns.data.map((item) => (
        <li key={item.town} className="border-b border-line last:border-b-0">
          <button
            type="button"
            aria-pressed={item.town === town}
            onClick={() => onPick(item.town)}
            className={`flex w-full items-center gap-2 py-3 text-left hover:text-teal focus-visible:outline-2 focus-visible:outline-teal ${item.town === town ? 'font-semibold text-teal' : 'text-foreground'}`}
          >
            {item.town === town ? <CheckIcon aria-hidden className="size-4 shrink-0" /> : null}
            <span className="flex-1">{item.town}</span>
            <span className="text-sm font-normal text-slate">{t('storesIn', { count: item.stores })}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};
