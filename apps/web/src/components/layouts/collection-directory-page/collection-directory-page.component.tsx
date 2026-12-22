'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';

import { ProductsLoadFailed } from '@/components/indicators/products-load-failed/products-load-failed.component';
import { CollectionCard } from '@/components/cards/collection-card/collection-card.component';

import type { ICollectionDirectoryPageProps } from './collection-directory-page.types';

// /collections: the collections in season as tiles. A collection shows only
// during its season (the API says which); out of season it's nowhere on the site.
// "Nothing in season" shows only for a list that did load
export const CollectionDirectoryPage = ({ initialList }: ICollectionDirectoryPageProps) => {
  const t = useTranslations('Collections');
  const { data, isError, refetch } = useCollectionsQuery(initialList);
  const items = data?.items ?? [];
  const active = items.filter((c) => c.active && c.total > 0);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 max-w-2xl text-slate">{t('intro')}</p>

      {active.length ? (
        <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((c) => (
            <li key={c.slug} className="min-w-0">
              <CollectionCard collection={c} />
            </li>
          ))}
        </ul>
      ) : data ? (
        <p className="mt-8 text-slate">{t('noneInSeason')}</p>
      ) : isError ? (
        <div className="mt-8">
          <ProductsLoadFailed text={t('unavailable')} onRetry={() => void refetch()} />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-card" />
          ))}
        </div>
      )}
    </section>
  );
};
