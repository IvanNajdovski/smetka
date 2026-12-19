'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';

import { Skeleton } from '@smetka/ui';
import { ChainStoresCard } from '@/components/cards/chain-stores-card/chain-stores-card.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';

import { filterChains } from './chain-directory-page.helpers';
import type { IChainDirectoryPageProps } from './chain-directory-page.types';

// /chains: every chain as a compact card in a grid (most stores first), its
// stores folded away by town; a search over chain, store and town names
// narrows the cards and opens the ones it found stores in
export const ChainDirectoryPage = ({ initialData }: IChainDirectoryPageProps) => {
  const t = useTranslations('ChainDirectory');
  const { data, isLoading, isError } = useChainDirectoryQuery(initialData);
  const [search, setSearch] = useState('');

  const q = search.trim();
  const { settings } = useUserSettings();
  const favorites = settings.data?.favoriteChainIds;
  const chains = useMemo(() => filterChains(data?.chains ?? [], q).sort((a, b) =>
    Number(!!favorites?.includes(b.item.chain.id)) - Number(!!favorites?.includes(a.item.chain.id))
  ), [data, q, favorites]);
  const storeTotal = useMemo(() => (data?.chains ?? []).reduce((n, c) => n + c.stores.length, 0), [data]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      {data ? <p className="mt-1 text-slate">{t('subtitle', { chains: data.chains.length, stores: storeTotal })}</p> : null}

      <SearchInput value={search} onChange={setSearch} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="mt-6 max-w-md" />

      {isLoading ? (
        <div aria-busy="true" className="mt-6 flex flex-col gap-6">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-72 rounded-card" />
          ))}
        </div>
      ) : isError || !data ? (
        <p className="mt-6 text-slate">{t('unavailable')}</p>
      ) : chains.length ? (
        <div className="mt-6 flex flex-col gap-6">
          {chains.map(({ item, stores }) => (
            // a new search remounts the cards, so the ones it matched open
            <ChainStoresCard key={`${item.chain.id}|${q}`} item={item} stores={stores} defaultOpen={Boolean(q) && stores !== item.stores} />
          ))}
        </div>
      ) : (
        <p className="mt-6 text-slate">{t('noMatch', { q })}</p>
      )}
    </section>
  );
};
