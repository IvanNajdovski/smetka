'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useBrandPageQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { BrandSummaryCard } from '@/components/cards/brand-summary-card/brand-summary-card.component';
import { BrandProductRow } from '@/components/lists/brand-product-row/brand-product-row.component';

import type { IBrandSpotlightItemProps } from './brand-spotlight-item.types';

// one brand in the home brand section: its summary card left, its products
// right: every product of the brand, the picked department chip's first
// (the chip chooses which brands show, not which products), with all its
// subcategories as chips.
export const BrandSpotlightItem = ({ brand, departmentId, chain }: IBrandSpotlightItemProps) => {
  const t = useTranslations('BrandSpotlight');
  const localName = useLocalName();
  const page = useBrandPageQuery(brand.id);

  return (
    <article className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {page.data ? (
        <>
          <BrandSummaryCard page={page.data} className="lg:self-start" />
          <BrandProductRow
            brandId={brand.id}
            brandName={localName({ mk: brand.name, en: brand.nameEn })}
            categories={page.data.categories}
            preferDepartmentId={departmentId}
            chain={chain}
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
