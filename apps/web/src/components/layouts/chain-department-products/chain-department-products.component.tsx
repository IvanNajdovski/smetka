'use client';

import Link from 'next/link';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IChainDepartmentProductsProps } from './chain-department-products.types';

// a hero highlight's "View all": every product the chain sells in that
// department, its promotions first, then where it's under the market, then
// the rest, each card with every chain's price
export const ChainDepartmentProducts = ({ chainSlug, departmentId }: IChainDepartmentProductsProps) => {
  // the same query the list below runs (react-query shares it): the heading comes from its first page
  const { data, isLoading, isError } = useLandingProductsInfiniteQuery({ departmentId, chain: chainSlug });

  const first = data?.pages[0];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4" />
        Home
      </Link>

      {isLoading ? (
        <Skeleton className="mt-4 mb-8 h-14 w-96 max-w-full" />
      ) : isError || !first?.chain || !first.department ? (
        <p className="mt-6 text-slate">This list isn&apos;t available.</p>
      ) : (
        <div className="mt-4 mb-8 flex items-center gap-4">
          {first.chain.logoUrl ? (
            <Link href={`/chains/${first.chain.slug}`} aria-label={`${first.chain.name}: stores and offers`} className="shrink-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
              <img
                src={resolveAssetUrl(first.chain.logoUrl)}
                alt={`${first.chain.name} logo`}
                className={`size-14 rounded-card border border-line object-contain p-1.5 transition-colors hover:border-teal ${logoPlateClass(first.chain.logoOnDark)}`}
              />
            </Link>
          ) : null}
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {first.department.nameEn} at{' '}
              <Link href={`/chains/${first.chain.slug}`} className="hover:text-teal">
                {first.chain.name}
              </Link>
            </h1>
            <p className="mt-1 text-sm text-slate">
              {first.total} products. Promotions first, then where {first.chain.name} is under the average price,
              each with every chain&apos;s price.
            </p>
          </div>
        </div>
      )}

      {isError ? null : (
        <CompareProductList
          departmentId={departmentId}
          chain={chainSlug}
          label={first?.department ? `${first.department.nameEn} at ${first.chain?.name ?? chainSlug}` : 'Products'}
        />
      )}
    </section>
  );
};
