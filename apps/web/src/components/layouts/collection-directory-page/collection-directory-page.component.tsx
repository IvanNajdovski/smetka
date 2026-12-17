'use client';

import { useTranslations } from 'next-intl';

import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';

import { CollectionCard } from '@/components/cards/collection-card/collection-card.component';

import type { ICollectionDirectoryPageProps } from './collection-directory-page.types';

// /collections: the collections in season as tiles, then the rest of the
// year's, soonest first, each saying when it's back
export const CollectionDirectoryPage = ({ initialList }: ICollectionDirectoryPageProps) => {
  const t = useTranslations('Collections');
  const { data } = useCollectionsQuery(initialList);
  const items = (data ?? initialList).items;
  const active = items.filter((c) => c.active);
  const later = items.filter((c) => !c.active);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 max-w-2xl text-slate">{t('intro')}</p>

      {active.length ? (
        <>
          <h2 className="mt-8 text-xl font-semibold">{t('inSeason')}</h2>
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((c) => (
              <li key={c.slug} className="min-w-0">
                <CollectionCard collection={c} />
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {later.length ? (
        <>
          <h2 className="mt-10 text-xl font-semibold">{t('later')}</h2>
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {later.map((c) => (
              <li key={c.slug} className="min-w-0">
                <CollectionCard collection={c} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
};
