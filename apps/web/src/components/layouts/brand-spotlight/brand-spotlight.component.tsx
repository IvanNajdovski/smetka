'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useLandingBrandsInfiniteQuery, useLandingHeroChainsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';

import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';

import { BrandSpotlightItem } from '@/components/layouts/brand-spotlight-item/brand-spotlight-item.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';

import type { IBrandSpotlightProps } from './brand-spotlight.types';

// the home page's top brands: a name search (names, aliases, either
// script; like the products section's), department chips, then two brands (summary
// card and products row each), two more per "Show more"
// (GET /landing/brands, most released products first); at the bottom, the
// brands with the most products on the site on the tilted band (from the
// hero's quick request, already loaded). On a chain page (`chain`): only
// that chain's brands and products (its own labels among them), without the
// band, and a first chip "Only at <chain>" for its own labels when it has any.
const OWN_CHIP = 'own';

export const BrandSpotlight = ({ chain }: IBrandSpotlightProps = {}) => {
  const t = useTranslations('BrandSpotlight');
  const tBrands = useTranslations('Brands');
  const localName = useLocalName();
  // a department id, OWN_CHIP or undefined ("All")
  const [filter, setFilter] = useState<string | undefined>();
  const ownOnly = Boolean(chain) && filter === OWN_CHIP;
  const departmentId = ownOnly ? undefined : filter;
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const { data, isPending, isError, isFetching, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useLandingBrandsInfiniteQuery({ departmentId, q, chain: chain?.slug, ownOnly });
  const { data: heroChains } = useLandingHeroChainsQuery(!chain);

  const brands = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const departments = data?.pages[0]?.departments ?? [];
  const total = data?.pages[0]?.total ?? 0;
  const ownBrandCount = data?.pages[0]?.ownBrandCount ?? 0;
  const chips = [
    ...(chain && (ownBrandCount || ownOnly) ? [{ id: OWN_CHIP, label: t('onlyAt', { chain: chain.name }) }] : []),
    ...departments.map((d) => ({ id: d.id, label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }) })),
  ];
  useTrackSearch(q, 'home-brands', data?.pages[0]?.total, !isFetching && !isPlaceholderData);

  if (isError && !data) return null;

  return (
    <section aria-labelledby="top-brands-heading" className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <h2 id="top-brands-heading" className="text-2xl font-semibold tracking-tight">
        {chain ? t('chainTitle', { chain: chain.name }) : t('title')}
      </h2>
      <p className="mt-1 text-sm text-slate">{chain ? t('chainSubtitle', { chain: chain.name }) : t('subtitle')}</p>

      <div className="mt-5 flex flex-col gap-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          label={t('brandSearchLabel')}
          placeholder={t('brandSearchPlaceholder')}
          className="max-w-md"
        />
        {chips.length ? (
          <FilterChipRow
            options={chips}
            value={filter}
            onChange={setFilter}
            allLabel={t('all')}
            label={t('filterLabel')}
          />
        ) : null}
      </div>

      {isPending ? (
        <div aria-busy="true" className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-96 rounded-card" />
        </div>
      ) : !brands.length ? (
        <p className="mt-6 text-slate">{q ? t('noMatch', { q }) : t('emptyDepartment')}</p>
      ) : (
        <div
          aria-busy={isPlaceholderData}
          className={`mt-6 flex flex-col gap-10 transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}
        >
          {brands.map((b) => (
            <BrandSpotlightItem key={b.id} brand={b} departmentId={departmentId} chain={chain?.slug} />
          ))}
        </div>
      )}

      {brands.length ? (
        <div className="mt-8 flex flex-col items-center gap-3">
          <p className="text-sm text-slate">{t('shown', { shown: brands.length, total })}</p>
          {hasNextPage ? (
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
              className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
            >
              {t('showMore')}
            </button>
          ) : null}
        </div>
      ) : null}

      {!chain && heroChains?.brands.length ? (
        <div className="mt-16">
          <h3 className="text-center text-lg font-semibold tracking-tight">{tBrands('onSmetka')}</h3>
          <BrandRibbon brands={heroChains.brands} label={tBrands('all')} className="mt-6" />
        </div>
      ) : null}
    </section>
  );
};
