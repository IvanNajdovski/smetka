'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';

import { useBrandPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { ManufacturerCard } from '@/components/cards/manufacturer-card/manufacturer-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { FilterChip } from '@/components/inputs/filter-chip/filter-chip.component';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IBrandPageProps } from './brand-page.types';

// /brands/[id]: a header (logo, name, description, website, the maker, the
// brand's categories as chips that filter the list), then its products on
// the compare list with a search, then similar brands on the ribbon
export const BrandPage = ({ brandId, initialData }: IBrandPageProps) => {
  const { data, isLoading, isError } = useBrandPageQuery(brandId, initialData);

  const [categoryId, setCategoryId] = useState<string | undefined>();

  const brand = data?.brand;
  const name = brand ? (brand.nameEn ?? brand.name) : '';

  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Home
        </Link>

        {isLoading ? (
          <Skeleton className="mt-4 h-56 rounded-card" />
        ) : isError || !data || !brand ? (
          <p className="mt-6 text-slate">This brand isn&apos;t available.</p>
        ) : (
          <>
            <header className="mt-4 rounded-card border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-col gap-6 md:flex-row">
                <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start">
                  <span className={`flex size-24 shrink-0 items-center justify-center rounded-card border border-line p-3 ${logoPlateClass(brand.logoOnDark)}`}>
                    {brand.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                      <img src={resolveAssetUrl(brand.logoUrl)} alt={`${name} logo`} className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span aria-hidden className="text-3xl font-semibold text-ink">
                        {name.charAt(0)}
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
                    {brand.nameEn && brand.nameEn !== brand.name ? <p className="text-sm text-slate">{brand.name}</p> : null}
                    {brand.privateLabelChain ? (
                      <p className="mt-2 inline-flex rounded-chip bg-teal-soft px-2.5 py-0.5 text-xs font-medium text-teal">
                        {brand.privateLabelChain.name}&apos;s own brand
                      </p>
                    ) : null}
                    {brand.description ? <p className="mt-3 max-w-2xl text-sm leading-6 text-ink-2">{brand.description}</p> : null}
                    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-slate">
                        {data.productCount} {data.productCount === 1 ? 'product' : 'products'}
                      </span>
                      {brand.websiteUrl ? (
                        <a
                          href={brand.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                        >
                          Website
                          <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5" />
                        </a>
                      ) : null}
                    </p>
                  </div>
                </div>
                {brand.manufacturer ? <ManufacturerCard manufacturer={brand.manufacturer} className="md:w-80 md:shrink-0" /> : null}
              </div>

              {data.categories.length > 1 ? (
                <div className="mt-6 border-t border-line pt-4">
                  <p className="mb-2 text-xs font-medium tracking-wide text-slate uppercase">Categories</p>
                  <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
                    <FilterChip label="All" checked={!categoryId} onChange={() => setCategoryId(undefined)} />
                    {data.categories.map((c) => (
                      <FilterChip
                        key={c.id}
                        label={`${c.nameEn ?? c.name} · ${c.productCount}`}
                        checked={categoryId === c.id}
                        onChange={(checked) => setCategoryId(checked ? c.id : undefined)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </header>

            <h2 className="mt-10 mb-4 text-xl font-semibold tracking-tight">{name} products</h2>
            <CompareProductList
              brandId={brandId}
              categoryId={categoryId}
              label={`${name} products`}
              emptyText={`No ${name} products are priced today.`}
            />
          </>
        )}
      </section>

      {data?.similarBrands.length ? (
        <section className="overflow-hidden pb-16">
          <h2 className="mx-auto mb-2 w-full max-w-6xl px-4 text-xl font-semibold tracking-tight sm:px-6">Similar brands</h2>
          <BrandRibbon brands={data.similarBrands} label={`Brands similar to ${name}`} className="mt-4" />
        </section>
      ) : null}
    </>
  );
};
