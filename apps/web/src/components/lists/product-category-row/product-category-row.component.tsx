'use client';

import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/16/solid';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import type { IProductCategoryRowProps } from './product-category-row.types';

// one /products row: the category's name and product count, "View all"
// (a link to its page, opened in place), and its most widely sold products on a carousel, each
// card with every chain's price
export const ProductCategoryRow = ({ row, href, onViewAll }: IProductCategoryRowProps) => {
  const t = useTranslations('ProductsPage');
  const localName = useLocalName();
  const name = localName({ mk: row.category.name, en: row.category.nameEn, sq: row.category.nameSq });
  const headingId = `row-${row.category.id}`;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="min-w-0 text-lg font-semibold tracking-tight">
          {name} <span className="text-sm font-normal whitespace-nowrap text-slate">· {t('productCount', { count: row.total })}</span>
        </h2>
        <a
          href={href}
          onClick={(e) => {
            // a new tab or window keeps the browser's own handling
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onViewAll(row.category.id);
          }}
          className="inline-flex shrink-0 items-center gap-1 py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {t('viewAll')}
          <ArrowRightIcon aria-hidden className="size-4" />
        </a>
      </div>
      <HighlightProductList products={row.items} showOffers />
    </section>
  );
};
