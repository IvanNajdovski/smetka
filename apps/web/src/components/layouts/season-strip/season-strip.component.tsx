'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { CollectionCard } from '@/components/cards/collection-card/collection-card.component';

// the home page's "In season" strip, under the hero: the collections in
// season today with products, three to a row (a sideways row on phones),
// and a link to every collection. The page renders it on the server (the
// query is in its dehydrated state); nothing in season, nothing shown
export const SeasonStrip = () => {
  const t = useTranslations('Collections');
  const localName = useLocalName();
  const { data } = useCollectionsQuery();
  const active = (data?.items ?? []).filter((c) => c.active && c.total > 0);
  if (!active.length) return null;
  const season = active.find((c) => c.season)?.season;

  return (
    <section aria-labelledby="season-strip-title" className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          {season ? <p className="text-xs font-semibold tracking-wider text-teal uppercase">{localName(season)}</p> : null}
          <h2 id="season-strip-title" className="mt-1 text-2xl font-semibold tracking-tight">
            {t('inSeason')}
          </h2>
        </div>
        <Link href="/collections" className="-my-1 py-1 text-sm font-medium text-teal hover:underline">
          {t('allCollections')} →
        </Link>
      </div>
      <ul className="-mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-3 [&::-webkit-scrollbar]:hidden">
        {active.map((c) => (
          <li key={c.slug} className="w-[78%] shrink-0 snap-start sm:w-auto">
            <CollectionCard collection={c} />
          </li>
        ))}
      </ul>
    </section>
  );
};
