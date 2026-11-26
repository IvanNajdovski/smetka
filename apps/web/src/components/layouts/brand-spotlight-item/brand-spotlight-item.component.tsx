'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useBrandPageQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { BrandSummaryCard } from '@/components/cards/brand-summary-card/brand-summary-card.component';
import { BrandProductRow } from '@/components/lists/brand-product-row/brand-product-row.component';

import type { IBrandSpotlightItemProps } from './brand-spotlight-item.types';

// one brand in the home brand section: its summary card left, its products
// right; with a department picked, only that department's products and
// subcategory chips. The row is keyed by department, so a new chip starts
// with an empty search and "All".
export const BrandSpotlightItem = ({ brand, departmentId }: IBrandSpotlightItemProps) => {
  const t = useTranslations('BrandSpotlight');
  const localName = useLocalName();
  const page = useBrandPageQuery(brand.id);

  const categories = (page.data?.categories ?? []).filter(
    (c) => !departmentId || c.parentId === departmentId || c.id === departmentId,
  );

  return (
    <article className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {page.data ? (
        <>
          <BrandSummaryCard page={page.data} className="lg:self-start" />
          <BrandProductRow
            key={departmentId ?? 'all'}
            brandId={brand.id}
            brandName={localName({ mk: brand.name, en: brand.nameEn })}
            categories={categories}
            departmentId={departmentId}
          />
        </>
      ) : page.isError ? (
        <p className="text-slate lg:col-span-2">{t('unavailable')}</p>
      ) : (
        <>
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-96 rounded-card" />
        </>
      )}
    </article>
  );
};
