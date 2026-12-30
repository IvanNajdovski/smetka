'use client';

import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/16/solid';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';
import { ProductsLoadFailed } from '@/components/indicators/products-load-failed/products-load-failed.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import type { IProductCategoryRowProps } from './product-category-row.types';

// one /products row: the category's name and product count, "View all"
// (a link to its page, opened in place), and its most widely sold products on a carousel, each
// card with every chain's price. A department row has its own subcategory
// chips: one picked fills the carousel with that subcategory's products
// (first page of the compare list) and "View all" opens it
export const ProductCategoryRow = ({ row, hrefOf, onViewAll, subcategoryId, onSubcategoryChange, followed = false, brandId, q }: IProductCategoryRowProps) => {
  const t = useTranslations('ProductsPage');
  const localName = useLocalName();
  const picked = row.subcategories?.find((s) => s.category.id === subcategoryId);
  const sub = useLandingProductsInfiniteQuery({ categoryId: picked?.category.id, brandId, q, followed, enabled: Boolean(picked) });

  const name = localName({ mk: row.category.name, en: row.category.nameEn, sq: row.category.nameSq });
  const headingId = `row-${row.category.id}`;
  const items = picked ? (sub.data?.pages[0]?.items ?? []) : row.items;
  const chips = (row.subcategories ?? []).map((s) => ({
    id: s.category.id,
    label: localName({ mk: s.category.name, en: s.category.nameEn, sq: s.category.nameSq }),
    count: s.total,
  }));

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="min-w-0 text-lg font-semibold tracking-tight">
          {name} <span className="text-sm font-normal whitespace-nowrap text-slate">· {t('productCount', { count: picked?.total ?? row.total })}</span>
        </h2>
        <a
          href={hrefOf(row.category, picked?.category)}
          onClick={(e) => {
            // a new tab or window keeps the browser's own handling
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onViewAll(row.category, picked?.category);
          }}
          className="inline-flex shrink-0 items-center gap-1 py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {t('viewAll')}
          <ArrowRightIcon aria-hidden className="size-4" />
        </a>
      </div>
      {chips.length > 1 && onSubcategoryChange ? (
        <FilterChipRow
          label={t('rowSubcategoriesLabel', { name })}
          allLabel={t('all')}
          options={chips}
          value={picked?.category.id}
          onChange={onSubcategoryChange}
          className="mb-3"
        />
      ) : null}
      {picked && (sub.isLoading || sub.isPlaceholderData) ? (
        <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Row} />
      ) : picked && sub.isError && !items.length ? (
        <ProductsLoadFailed onRetry={() => void sub.refetch()} />
      ) : (
        <HighlightProductList products={items} showOffers currentCategoryId={picked?.category.id ?? row.category.id} />
      )}
    </section>
  );
};
