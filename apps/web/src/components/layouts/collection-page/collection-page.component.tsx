'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useCollectionPageQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatLongDay } from '@/utils/helpers/date.helpers';

import { CollectionIcon } from '@/components/icons/collection-icon/collection-icon.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import { DIET_RULE_COLLECTIONS } from './collection-page.constants';
import type { ICollectionPageProps } from './collection-page.types';

// /collections/<slug> (out of season too, though nothing links to it then,
// with a line saying when it's back): the collection's name, season and what it holds,
// the other collections in season (one sideways row until lg, so they never
// push the products down), then its products as the compare
// list's cards (every chain's price), with department chips and a search
export const CollectionPage = ({ slug, initialPage }: ICollectionPageProps) => {
  const t = useTranslations('Collections');
  const locale = useLocale();
  const localName = useLocalName();
  const { data } = useCollectionPageQuery(slug, initialPage);
  const page = data ?? initialPage;
  const { collection } = page;
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const name = localName(collection.name);

  const departmentOptions = useMemo(
    () => page.departments.map((d) => ({ id: d.id, label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }), count: d.total })),
    [page.departments, localName],
  );

  const seasonLine = collection.active
    ? [collection.season ? localName(collection.season) : undefined, collection.endsOn ? t('until', { day: formatLongDay(collection.endsOn, locale) }) : undefined]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="text-sm text-slate">
        <Link href="/" className="-my-1 py-1 hover:text-teal hover:underline">
          {t('home')}
        </Link>
        {' › '}
        <Link href="/collections" className="-my-1 py-1 hover:text-teal hover:underline">
          {t('title')}
        </Link>
        {' › '}
        <span aria-current="page">{name}</span>
      </nav>

      <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-card bg-teal-soft text-teal">
              <CollectionIcon slug={collection.slug} className="size-7" />
            </span>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{name}</h1>
            {seasonLine ? (
              <span className="rounded-chip bg-teal-soft px-2.5 py-1 text-sm font-semibold text-teal">{seasonLine}</span>
            ) : null}
          </div>
          <p className="mt-4 leading-relaxed text-ink-2">{localName(collection.description)}</p>
          {DIET_RULE_COLLECTIONS.has(collection.slug) ? <p className="mt-2 text-sm text-slate">{t('dietNote')}</p> : null}
          {!collection.active && collection.startsOn ? (
            <p className="mt-3 rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink-2">
              {t('offSeason', { day: formatLongDay(collection.startsOn, locale) })}
            </p>
          ) : null}
        </div>

        {page.related.length ? (
          <aside aria-label={t('related')} className="flex min-w-0 shrink-0 flex-col gap-2 lg:w-72">
            <p className="text-xs font-semibold tracking-wider text-slate uppercase">{t('related')}</p>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:overflow-visible lg:p-0 [&::-webkit-scrollbar]:hidden">
              {page.related.map((r) => (
                <Link
                  key={r.slug}
                  href={`/collections/${r.slug}`}
                  className="flex shrink-0 items-center gap-2 rounded-card border border-line bg-surface px-3 py-2 text-foreground hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal lg:gap-3 lg:p-3"
                >
                  <CollectionIcon slug={r.slug} className="size-5 shrink-0 text-teal" />
                  <span className="min-w-0 font-semibold whitespace-nowrap lg:flex-1 lg:whitespace-normal">{localName(r.name)}</span>
                  <span aria-hidden className="hidden text-teal lg:inline">
                    →
                  </span>
                </Link>
              ))}
            </div>
          </aside>
        ) : null}
      </div>

      <div className="mt-8">
        <CompareProductList
          collection={collection.slug}
          departmentId={departmentId}
          label={t('listLabel', { name })}
          emptyText={t('empty')}
          filters={
            departmentOptions.length > 1 ? (
              <FilterChipRow
                label={t('departmentsLabel')}
                allLabel={t('all')}
                options={departmentOptions}
                value={departmentId}
                onChange={setDepartmentId}
              />
            ) : undefined
          }
        />
      </div>
    </section>
  );
};
