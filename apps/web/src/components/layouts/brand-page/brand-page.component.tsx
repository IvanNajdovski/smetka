'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';

import { useBrandPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { ManufacturerCard } from '@/components/cards/manufacturer-card/manufacturer-card.component';
import { FilterChip, Skeleton } from '@smetka/ui';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IBrandPageProps } from './brand-page.types';

// /brands/[id]: a header (logo, name, description, website, the maker, the
// brand's categories as chips that filter the list), then its products on
// the compare list with a search, then similar brands on the ribbon
export const BrandPage = ({ brandId, initialData }: IBrandPageProps) => {
  const t = useTranslations('BrandPage');
  const tp = useTranslations('ProductPage');
  const localName = useLocalName();
  const { data, isLoading, isError } = useBrandPageQuery(brandId, initialData);

  const [categoryId, setCategoryId] = useState<string | undefined>();

  const brand = data?.brand;
  const name = brand ? localName({ mk: brand.name, en: brand.nameEn }) : '';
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
        ) : isError || !data || !brand ? (
          <p className="mt-6 text-slate">{t('unavailable')}</p>
        ) : (
          <>
            <header className="mt-4 rounded-card border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-col gap-6 md:flex-row">
                <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start">
                  <span className={`flex size-24 shrink-0 items-center justify-center rounded-card border border-line p-3 ${logoPlateClass(brand.logoOnDark)}`}>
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
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
                    {name !== brand.name ? <p className="text-sm text-slate">{brand.name}</p> : null}
                    {brand.privateLabelChain ? (
                      <p className="mt-2 inline-flex rounded-chip bg-teal-soft px-2.5 py-0.5 text-xs font-medium text-teal">
                        {t('ownBrand', { chain: brand.privateLabelChain.name })}
                      </p>
                    ) : null}
                    {description ? <p className="mt-3 max-w-2xl text-sm leading-6 text-ink-2">{description}</p> : null}
                    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-slate">
                        {t('productCount', { count: data.productCount })}
                      </span>
                      {brand.websiteUrl ? (
                        <a
                          href={brand.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                        >
                          {t('website')}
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
                  <p className="mb-2 text-xs font-medium tracking-wide text-slate uppercase">{t('categories')}</p>
                  <div role="group" aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
                    <FilterChip label={t('all')} checked={!categoryId} onChange={() => setCategoryId(undefined)} />
                    {data.categories.map((c) => (
                      <FilterChip
                        key={c.id}
                        label={`${localName({ mk: c.name, en: c.nameEn, sq: c.nameSq })} · ${c.productCount}`}
                        checked={categoryId === c.id}
                        onChange={(checked) => setCategoryId(checked ? c.id : undefined)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </header>

            <h2 className="mt-10 mb-4 text-xl font-semibold tracking-tight">{t('products', { brand: name })}</h2>
            <CompareProductList
              brandId={brandId}
              categoryId={categoryId}
              label={t('products', { brand: name })}
              emptyText={t('empty', { brand: name })}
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
