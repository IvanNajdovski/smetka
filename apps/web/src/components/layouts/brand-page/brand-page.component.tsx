'use client';

import { useDeferredValue, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ArrowDownIcon, ArrowLeftIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';

import { useBrandPageQuery, useBrandProductRowsQuery } from '@/api/queries/landing/landing.queries';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import { ManufacturerCard } from '@/components/cards/manufacturer-card/manufacturer-card.component';
import { FilterChip, Skeleton } from '@smetka/ui';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { ReportProblemButton } from '@/components/buttons/report-problem-button/report-problem-button.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { ProductCategoryRows } from '@/components/lists/product-category-rows/product-category-rows.component';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IBrandPageProps } from './brand-page.types';

// /brands/[id]: a header (logo, name, description, product / chain /
// category counts, buttons to the prices and its website; on the right its
// most widely sold products and the maker; the brand's categories as chips
// that filter the list), then its products on
// the compare list with a search ("By category": a row per department, each
// with its own subcategory chips, until a chip, "View all" or a search narrows it), then similar brands on the ribbon
export const BrandPage = ({ brandId, initialData }: IBrandPageProps) => {
  const t = useTranslations('BrandPage');
  const tp = useTranslations('ProductPage');
  const tc = useTranslations('Compare');
  const localName = useLocalName();
  const { data, isLoading, error, refetch } = useBrandPageQuery(brandId, initialData);

  // gone, or only not loaded (then it can be tried again)
  const isMissing = ErrorHelpers.isMissing(error);

  const [categoryId, setCategoryId] = useState<string | undefined>();
  // a department row's "View all" (By category): that department's products in the grid
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const pickCategory = (id: string | undefined) => {
    setCategoryId(id);
    setDepartmentId(undefined);
  };
  const [view, setView] = useState(ProductViewModeEnum.All);
  const [q, setQ] = useState<string | undefined>();
  // the toggle flips at once; the heavier list catches up
  const shownView = useDeferredValue(view);
  // until the new view has rendered, its placeholder instead of the old one
  const pendingSkeleton =
    view === shownView ? undefined : view === ProductViewModeEnum.All ? (
      <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Grid} />
    ) : (
      <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Rows} />
    );
  const hasCategories = (data?.categories.length ?? 0) > 1;
  const showRows = hasCategories && shownView === ProductViewModeEnum.Categories && !categoryId && !departmentId;
  const rows = useBrandProductRowsQuery(brandId, showRows, q);

  const brand = data?.brand;
  const name = brand ? localName({ mk: brand.name, en: brand.nameEn }) : '';
  const showcase = data?.showcase ?? [];
  // a company page exists once one of its brands has a released product, priced
  // today or not: the showcase holds those (an own label's chain is no company page)
  const linkCompanies = showcase.length > 0 && !brand?.privateLabelChain;
  const stats = data
    ? [
        { label: t('statProducts'), value: data.productCount },
        { label: t('statChains'), value: data.chainCount ?? 0 },
        { label: t('statCategories'), value: data.categories.length },
      ].filter((s) => s.value > 0)
    : [];
  const description = brand?.description
    ? localName({ mk: brand.descriptionMk || brand.description, en: brand.description, sq: brand.descriptionSq })
    : undefined;

  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {tp('home')}
        </Link>

        {isLoading ? (
          <Skeleton className="mt-4 h-56 rounded-card" />
        ) : !data || !brand ? (
          <div className="mt-6 flex flex-col items-start gap-3">
            <p className="text-slate">{t(isMissing ? 'unavailable' : 'loadError')}</p>
            {isMissing ? null : (
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('retry')}
              </button>
            )}
          </div>
        ) : (
          <>
            <header className="relative isolate mt-4 overflow-hidden rounded-card border border-line bg-[color-mix(in_oklab,var(--color-teal)_6%,var(--color-background))]">
              <div aria-hidden className="h-1.5 bg-teal" />
              <div className={`grid gap-6 p-5 sm:p-8 lg:gap-10 ${showcase.length ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]' : ''}`}>
                <div className="flex min-w-0 flex-col gap-5">
                  <div className="flex items-center gap-4 sm:gap-5">
                    <span className={`flex size-20 shrink-0 items-center justify-center rounded-card border border-line p-2.5 shadow-lg shadow-ink/10 sm:size-24 ${logoPlateClass(brand.logoOnDark)}`}>
                      {brand.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                        <img src={resolveAssetUrl(brand.logoUrl)} alt={t('logoAlt', { brand: name })} className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span aria-hidden className="text-3xl font-semibold text-ink">
                          {name.charAt(0)}
                        </span>
                      )}
                    </span>
                    <div className="min-w-0">
                      {brand.privateLabelChain ? (
                        <p className="mb-1 inline-flex rounded-chip bg-teal-soft px-2.5 py-0.5 text-xs font-medium text-teal">
                          {t('ownBrand', { chain: brand.privateLabelChain.name })}
                        </p>
                      ) : null}
                      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{name}</h1>
                      {name !== brand.name ? <p className="text-sm text-slate">{brand.name}</p> : null}
                    </div>
                  </div>

                  {description ? <p className="max-w-2xl text-sm leading-6 text-ink-2 sm:text-base sm:leading-7">{description}</p> : null}

                  {stats.length ? (
                    <dl className="flex gap-2 sm:gap-3">
                      {stats.map((s) => (
                        <div key={s.label} className="min-w-0 flex-1 rounded-control border border-line bg-surface/80 px-3 py-2.5 sm:px-4 sm:py-3">
                          <dt className="text-xs text-slate">{s.label}</dt>
                          <dd className="mt-0.5 text-xl font-semibold tracking-tight text-foreground tabular-nums sm:text-2xl">{s.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {data.productCount ? (
                      <a
                        href="#brand-products"
                        className="inline-flex items-center gap-1.5 rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                      >
                        {t('comparePrices')}
                        <ArrowDownIcon aria-hidden className="size-4" />
                      </a>
                    ) : null}
                    {brand.websiteUrl ? (
                      <a
                        href={brand.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                      >
                        {t('website')}
                        <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 text-ink-2" />
                      </a>
                    ) : null}
                    <ReportProblemButton target="brand" id={brandId} name={name} className="ml-auto self-center px-2 py-2.5" />
                  </div>
                  {brand.manufacturer && !showcase.length ? (
                    <ManufacturerCard currentBrandId={brand.id} manufacturer={brand.manufacturer} linked={linkCompanies} />
                  ) : null}
                  {brand.distributor && !showcase.length ? (
                    <ManufacturerCard currentBrandId={brand.id} manufacturer={brand.distributor} asDistributor linked={linkCompanies} />
                  ) : null}
                </div>

                {showcase.length ? (
                <div className="flex min-w-0 flex-col gap-4">
                  {showcase.length ? (
                    <ul aria-label={t('showcase', { brand: name })} className="grid grid-cols-4 gap-2 sm:gap-3">
                      {showcase.map((p, i) => (
                        <li key={p.id} className={i === 0 ? 'col-span-2 row-span-2' : undefined}>
                          <Link
                            href={`/products/${p.id}`}
                            title={localName({ mk: p.name, en: p.nameEn })}
                            className="flex aspect-square items-center justify-center overflow-hidden rounded-card border border-line bg-white p-2 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
                            <img
                              src={i === 0 ? resolveAssetUrl(p.imageUrl) : resolveThumbUrl(p.imageUrl)}
                              alt={localName({ mk: p.name, en: p.nameEn })}
                              className="max-h-full max-w-full object-contain"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {brand.manufacturer ? <ManufacturerCard currentBrandId={brand.id} manufacturer={brand.manufacturer} linked={linkCompanies} /> : null}
                  {brand.distributor ? (
                    <ManufacturerCard currentBrandId={brand.id} manufacturer={brand.distributor} asDistributor linked={linkCompanies} />
                  ) : null}
                </div>
                ) : null}
              </div>

              {data.categories.length > 1 ? (
                <div className="border-t border-line px-5 py-4 sm:px-8">
                  <p className="mb-2 text-xs font-medium tracking-wide text-slate uppercase">{t('categories')}</p>
                  <div role="group" aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
                    <FilterChip label={t('all')} checked={!categoryId && !departmentId} onChange={() => pickCategory(undefined)} />
                    {data.categories.map((c) => (
                      <FilterChip
                        key={c.id}
                        label={`${localName({ mk: c.name, en: c.nameEn, sq: c.nameSq })} · ${c.productCount}`}
                        checked={categoryId === c.id}
                        onChange={(checked) => pickCategory(checked ? c.id : undefined)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </header>

            <h2 id="brand-products" className="mt-10 mb-4 scroll-mt-20 text-xl font-semibold tracking-tight">{t('products', { brand: name })}</h2>
            <CompareProductList
              brandId={brandId}
              departmentId={departmentId}
              categoryId={categoryId}
              label={t('products', { brand: name })}
              emptyText={t('empty', { brand: name })}
              toolbar={hasCategories ? <ViewModeToggle
                    value={view}
                    onChange={(mode) => {
                      // a new view starts from the top, without the other one's picks
                      setView(mode);
                      pickCategory(undefined);
                    }}
                  /> : undefined}
              showRows={showRows}
              onSearchChange={setQ}
              pendingSkeleton={pendingSkeleton}
              rowsView={
                
                  <ProductCategoryRows
                    rows={rows.data?.rows ?? []}
                    isLoading={rows.isLoading}
                    isError={rows.isError}
                    isStale={rows.isPlaceholderData}
                    q={q}
                    emptyText={q ? tc('noMatch', { q }) : t('empty', { brand: name })}
                    hrefOf={(c, sub) => `#${(sub ?? c).id}`}
                    onViewAll={(category, sub) => (sub ? pickCategory(sub.id) : setDepartmentId(category.id))}
                    brandId={brandId}
                  />
                
              }
            />
          </>
        )}
      </section>

      {data?.similarBrands.length ? (
        <section className="overflow-hidden pb-16">
          <h2 className="mx-auto mb-2 w-full max-w-6xl px-4 text-xl font-semibold tracking-tight sm:px-6">{t('similar')}</h2>
          <BrandRibbon brands={data.similarBrands} label={t('similarTo', { brand: name })} className="mt-4" />
        </section>
      ) : null}
    </>
  );
};
