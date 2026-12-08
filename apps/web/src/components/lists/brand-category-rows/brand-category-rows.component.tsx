'use client';

import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/16/solid';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { BrandDirectoryCard } from '@/components/cards/brand-directory-card/brand-directory-card.component';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { BrandListSkeleton } from '@/components/indicators/brand-list-skeleton/brand-list-skeleton.component';
import { BrandListSkeletonVariantEnum } from '@/components/indicators/brand-list-skeleton/brand-list-skeleton.constants';
import { WindowVirtualList } from '@/components/lists/window-virtual-list/window-virtual-list.component';

import { BRAND_ROW_ESTIMATE_PX } from './brand-category-rows.constants';
import type { IBrandCategoryRowsProps } from './brand-category-rows.types';

// /brands "By category": a row per department (the chips' order) of its
// brands with the most products there, the cards showing those products;
// "View all" opens the department in "All". Virtualized like the product rows
export const BrandCategoryRows = ({ rows, isLoading, isError, onViewAll }: IBrandCategoryRowsProps) => {
  const t = useTranslations('BrandDirectory');
  const localName = useLocalName();

  if (isLoading) return <BrandListSkeleton variant={BrandListSkeletonVariantEnum.Rows} />;
  if (!rows.length) return <p className="text-slate">{isError ? t('unavailable') : t('empty')}</p>;
  return (
    <WindowVirtualList
      items={rows}
      getKey={(row) => row.category.id}
      estimateSize={BRAND_ROW_ESTIMATE_PX}
      itemClassName="pb-12"
      renderItem={(row) => {
        const name = localName({ mk: row.category.name, en: row.category.nameEn, sq: row.category.nameSq });
        const headingId = `brand-row-${row.category.id}`;
        return (
          <section aria-labelledby={headingId} className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id={headingId} className="min-w-0 text-lg font-semibold tracking-tight">
                {name} <span className="text-sm font-normal whitespace-nowrap text-slate">· {t('count', { count: row.total })}</span>
              </h2>
              <button
                type="button"
                onClick={() => onViewAll(row.category)}
                className="inline-flex shrink-0 items-center gap-1 py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('viewAll')}
                <ArrowRightIcon aria-hidden className="size-4" />
              </button>
            </div>
            <ScrollRow label={name} fadeClass="from-background">
              {row.items.map((b) => (
                // the row's gap-2 plus pr-2: the grid's gap-4 between cards
                <li key={b.id} className="w-80 shrink-0 pr-2 sm:w-96">
                  <BrandDirectoryCard brand={b} />
                </li>
              ))}
            </ScrollRow>
          </section>
        );
      }}
    />
  );
};
