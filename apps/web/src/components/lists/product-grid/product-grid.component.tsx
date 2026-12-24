'use client';

import { useTranslations } from 'next-intl';
import { LISTING_MAX_PRODUCTS } from '@smetka/validation';

import { ProductCard } from '@/components/cards/product-card/product-card.component';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';

import type { IProductGridProps } from './product-grid.types';

// a grid of product cards (one row per chain, cheapest first), with
// "Showing x of y" and "Load more"; the caller owns the query, so the home
// page's tabs and the compare lists share one look
export const ProductGrid = ({
  products,
  label,
  isLoading,
  isError,
  isLoadMoreError = false,
  onRetry,
  isStale = false,
  total,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  emptyText,
  currentCategoryId,
  cardFooter,
}: IProductGridProps) => {
  const t = useTranslations('Compare');
  const tc = useTranslations('Common');

  if (isLoading) {
    return <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Grid} />;
  }
  if (isError && !products.length) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-slate">{t('error')}</p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
            {tc('retry')}
          </button>
        ) : null}
      </div>
    );
  }
  if (!products.length) return <p className="text-slate">{emptyText}</p>;

  return (
    <>
      <ul
        aria-label={label}
        aria-busy={isStale}
        className={`grid grid-cols-1 gap-x-3 gap-y-6 transition-opacity sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 ${isStale ? 'opacity-60' : ''}`}
      >
        {products.map((product) => (
          <li key={`${product.goldProductId}-${product.chain.id}`} className="grid">
            <ProductCard product={product} offers={product.offers} currentCategoryId={currentCategoryId} footer={cardFooter?.(product)} />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col items-center gap-3">
        <p className="text-xs text-slate" aria-live="polite">
          {tc('showing', { shown: products.length, total })}
        </p>
        {isLoadMoreError && !isFetchingNextPage ? (
          <p role="alert" className="text-sm text-slate">{tc('loadMoreError')}</p>
        ) : null}
        {!hasNextPage && products.length >= LISTING_MAX_PRODUCTS && total > products.length ? (
          <p className="text-sm text-slate">{tc('narrowList')}</p>
        ) : null}
        {hasNextPage ? (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isFetchingNextPage}
            className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
          >
            {isFetchingNextPage ? tc('loading') : isLoadMoreError ? tc('retry') : tc('loadMore')}
          </button>
        ) : null}
      </div>
    </>
  );
};
